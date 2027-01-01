"""Fenêtre de navigateur externe (Netflix, Disney+… dans Google Chrome) et pointeur.

Toute la vidéo (YouTube, TV, fichiers) passe par le lecteur intégré de l'interface (HTML5) :
Chablais TV OS Light n'embarque pas de lecteur externe.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

from aiohttp import ClientSession, ClientTimeout

CDP_PORT = 9223                  # Chrome « prêt à l'emploi » : pilotage local (127.0.0.1) par le serveur
HERE = Path(__file__).resolve().parent


def screen_size() -> tuple[int, int]:
    """Taille à donner aux fenêtres : celle de l'écran, plus un pixel de haut. Sans ce pixel (hors de
    l'écran), Chrome retire une ligne à droite et en bas ; l'accueil, derrière, y recevait les clics.
    Sans gestionnaire de fenêtres, ni Chrome ne
    savent se mettre seuls en plein écran : on leur donne position et taille."""
    try:
        out = subprocess.run(["xrandr", "--current"], capture_output=True, text=True, timeout=5,
                             env={**os.environ, "DISPLAY": os.environ.get("DISPLAY", ":0")}).stdout
        m = re.search(r"current (\d+) x (\d+)", out)
        if m:
            return int(m.group(1)), int(m.group(2)) + 1
    except (OSError, subprocess.SubprocessError):
        pass
    return 1920, 1081


def forget_passwords(profile: str):
    """Mots de passe déjà enregistrés par Chrome : supprimés (le gestionnaire est désactivé
    par politique). Les connexions aux services (cookies) restent."""
    import glob
    for f in glob.glob(os.path.join(profile, "*", "Login Data*")):
        try:
            os.remove(f)
        except OSError:
            pass


def forget_window_placement(profile: str):
    """Chrome réutilise la taille de fenêtre mémorisée, qui primerait sur --window-size."""
    prefs = os.path.join(profile, "Default", "Preferences")
    try:
        with open(prefs, encoding="utf-8") as f:
            d = json.load(f)
        b = d.get("browser", {})
        if b.pop("window_placement", None) is not None or b.pop("app_window_placement", None) is not None:
            with open(prefs, "w", encoding="utf-8") as f:
                json.dump(d, f)
    except (OSError, ValueError):
        pass


def service_name(url: str) -> str:
    host = re.sub(r"^https?://(www\.|open\.|play\.)?", "", url or "").split("/")[0]
    known = {"netflix": "Netflix", "disneyplus": "Disney+", "spotify": "Spotify", "youtube": "YouTube",
             "sunrise": "Sunrise TV", "rts": "Play RTS", "rtp": "RTP Play", "primevideo": "Prime Video"}
    for k, v in known.items():
        if k in host:
            return v
    return host or "l'application"


class ExternalBrowser:
    """Opens a full browser window above the shell for sites that refuse iframes
    and for DRM services (Netflix, Disney+, Play RTS protected content).

    Google Chrome is preferred because it ships the Widevine CDM; Chromium is the
    fallback (no DRM). The profile is persistent so that logins survive reboots."""

    PROFILE = os.path.expanduser("~/.local/share/chablais/browser")

    def __init__(self, dev: bool, on_closed=None):
        self.lang = lambda: "fr"          # langue de la TV (posée par app.py)
        self.dev = dev
        self.proc = None
        self.corner = None
        self.bar = 0                 # hauteur laissée en bas à la barre « Retour à Chablais » (20 Minutes)
        # Chrome gardé ouvert en arrière-plan, sans fenêtre : sur le disque dur de l'iMac un
        # démarrage à froid prend de longues secondes, à l'ouverture comme à la fermeture.
        # Ouvrir Disney+ = une fenêtre de plus (≈0,1 s) ; quitter = fermer la fenêtre.
        self.warm_proc = None
        self.target = None           # fenêtre ouverte dans le Chrome prêt (id CDP)
        self.keep_warm = False       # réglage « Ouverture rapide » (activé par le serveur au démarrage)
        self.on_closed = on_closed      # rappel quand la fenêtre se ferme (coin actif, plantage…)
        self.binary = next((b for b in ("google-chrome-stable", "google-chrome", "chromium", "chromium-browser")
                            if shutil.which(b)), None)

    @property
    def drm(self) -> bool:
        return bool(self.binary and "google-chrome" in self.binary)

    @property
    def available(self):
        return bool(self.binary) and not self.dev and os.name == "posix"

    def _args(self, w: int, h: int) -> list[str]:
        return [self.binary, f"--user-data-dir={self.PROFILE}", "--ipc-connection-timeout=120", "--start-fullscreen", "--kiosk",
                "--window-position=0,0", f"--window-size={w},{h}", "--force-device-scale-factor=1",
                "--no-first-run", "--no-default-browser-check", "--disable-infobars",
                "--disable-session-crashed-bubble", "--autoplay-policy=no-user-gesture-required",
                "--password-store=basic", f"--lang={self._locale()}", "--hide-scrollbars",
                "--enable-features=VaapiVideoDecoder",
                # pas de traduction ni de modèles téléchargés (traduction locale, IA embarquée)
                "--disable-features=Translate,TranslateUI,TranslationAPI,LanguageDetectionAPI,"
                "OptimizationGuideModelDownloading,OptimizationHintsFetching,OnDeviceModelService,MediaRouter"]

    def _locale(self) -> str:
        code = self.lang()
        return {"zh": "zh-CN", "pt": "pt-PT"}.get(code, code)

    def _env(self) -> dict:
        env = {**os.environ, "DISPLAY": os.environ.get("DISPLAY", ":0")}
        if self.lang() != "fr":              # sous Linux, Chrome suit LANGUAGE plutôt que --lang
            env["LANGUAGE"] = self._locale().replace("-", "_")
        return env

    # ------------------------------------------------------------ Chrome prêt à l'emploi
    async def warm(self):
        """Lance Chrome en arrière-plan sans fenêtre (appelé quelques secondes après le
        démarrage, puis après chaque fermeture inattendue)."""
        if not self.keep_warm or not self.available or (self.warm_proc and self.warm_proc.returncode is None):
            return
        if self.proc and self.proc.returncode is None:      # une fenêtre « à froid » tient le profil
            return
        forget_window_placement(self.PROFILE)
        forget_passwords(self.PROFILE)
        try:
            self.warm_proc = await asyncio.create_subprocess_exec(
                *self._args(*screen_size()), f"--remote-debugging-port={CDP_PORT}", "--remote-debugging-address=127.0.0.1",
                "--no-startup-window",
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=self._env())
        except OSError:
            self.warm_proc = None
            return
        asyncio.create_task(self._watch_warm(self.warm_proc))

    async def _watch_warm(self, proc):
        await proc.wait()
        if self.warm_proc is proc:
            self.warm_proc = None
            if self.target:                              # Chrome a planté avec Disney+ ouvert
                self.target = None
                await self._stop_corner()
                if self.on_closed:
                    await self.on_closed()
            await asyncio.sleep(30)
            await self.warm()

    async def _cdp(self, method: str, params: dict | None = None, timeout: float = 6) -> dict:
        async with ClientSession(timeout=ClientTimeout(total=timeout)) as s:
            async with s.get(f"http://127.0.0.1:{CDP_PORT}/json/version") as r:
                ws_url = (await r.json())["webSocketDebuggerUrl"]
            async with s.ws_connect(ws_url, max_msg_size=0) as ws:
                await ws.send_json({"id": 1, "method": method, "params": params or {}})
                async for msg in ws:
                    d = json.loads(msg.data)
                    if d.get("id") == 1:
                        if "error" in d:
                            raise RuntimeError(d["error"].get("message", "CDP"))
                        return d.get("result", {})
        raise RuntimeError("CDP : pas de réponse")

    async def _targets(self) -> set[str] | None:
        try:
            async with ClientSession(timeout=ClientTimeout(total=3)) as s:
                async with s.get(f"http://127.0.0.1:{CDP_PORT}/json/list") as r:
                    return {t["id"] for t in await r.json() if t.get("type") == "page"}
        except Exception:                                # noqa: BLE001 — Chrome occupé ou fermé
            return None

    async def _open_warm(self, url: str) -> bool:
        if not (self.warm_proc and self.warm_proc.returncode is None):
            return False
        w, h = self._size()
        before = await self._targets()
        if before is None:
            return False
        try:
            # Fenêtre « application » (sans onglets ni barre d'adresse) : Chrome relancé avec
            # --app transmet la demande au Chrome déjà ouvert (même profil) puis se termine ;
            # pas de démarrage à froid. Une fenêtre créée par CDP serait un Chrome normal.
            p = await asyncio.create_subprocess_exec(
                *self._args(*self._size()), f"--app={url}",
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=self._env())
            try:
                await asyncio.wait_for(p.wait(), 8)
            except asyncio.TimeoutError:
                p.kill()
                return False
            tid = None
            for _ in range(40):                           # la nouvelle fenêtre apparaît dans la liste
                now = await self._targets()
                new = (now or set()) - before
                if new:
                    tid = next(iter(new))
                    break
                await asyncio.sleep(0.1)
            if not tid:
                return False
            try:
                win = await self._cdp("Browser.getWindowForTarget", {"targetId": tid})
                await self._cdp("Browser.setWindowBounds", {"windowId": win["windowId"],
                                "bounds": {"left": 0, "top": 0, "width": w, "height": h}})
            except Exception:                            # noqa: BLE001 — xdotool recale ensuite
                pass
        except Exception:                                # noqa: BLE001 — Chrome pas encore prêt
            return False
        self.target = tid
        asyncio.create_task(self._fit(self.warm_proc, self._env(), (0.3, 1.2, 3)))
        if self.bar:
            asyncio.create_task(self._make_room(tid))
        asyncio.create_task(self._watch_target(tid))
        return True

    async def _make_room(self, tid: str):
        """Chrome remet sa fenêtre à la taille de l'écran juste après l'ouverture : on lui redonne la place
        au-dessus de la barre de retour, sinon le bas du site serait caché dessous."""
        for delay in (0.6, 1.2, 3):
            await asyncio.sleep(delay)
            if self.target != tid:
                return
            w, h = self._size()
            try:
                win = await self._cdp("Browser.getWindowForTarget", {"targetId": tid})
                await self._cdp("Browser.setWindowBounds", {"windowId": win["windowId"],
                                "bounds": {"left": 0, "top": 0, "width": w, "height": h}})
            except Exception:                            # noqa: BLE001 — fenêtre refermée entre-temps
                pass

    async def _watch_target(self, tid: str):
        """Fenêtre fermée autrement que par close() (Disney+ qui se ferme, plantage) : on prévient le shell."""
        misses = 0
        while self.target == tid:
            await asyncio.sleep(1.5)
            ids = await self._targets()
            misses = misses + 1 if ids is not None and tid not in ids else 0
            if misses >= 2 and self.target == tid:
                self.target = None
                await self._stop_corner()
                if self.on_closed:
                    await self.on_closed()

    # ------------------------------------------------------------ ouverture / fermeture
    def _size(self) -> tuple[int, int]:
        """Place de la fenêtre : tout l'écran, moins la barre de retour quand il y en a une."""
        w, h = screen_size()
        return (w, h - 1 - self.bar) if self.bar else (w, h)

    async def open(self, url: str, name: str = "", bar: bool = False) -> dict:
        await self.close(rewarm=False)     # sinon deux démarrages se disputeraient le même profil
        self.bar = round((screen_size()[1] - 1) * 0.055) if bar and shutil.which("chablais-corner") else 0
        if not self.available:
            return {"ok": False, "simulated": True}
        env = self._env()
        if not await self._open_warm(url):
            # démarrage à froid (premier lancement, Chrome prêt indisponible)
            if self.warm_proc and self.warm_proc.returncode is None:
                self.warm_proc.terminate()
                self.warm_proc = None
            forget_window_placement(self.PROFILE)
            self.proc = await asyncio.create_subprocess_exec(
                *self._args(*self._size()), f"--app={url}",
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=env)
            proc = self.proc
            asyncio.create_task(self._fit(proc, env))
            asyncio.create_task(self._watch(proc))
        corner = shutil.which("chablais-corner")
        if corner:
            label = name or service_name(url)
            self.corner = await asyncio.create_subprocess_exec(
                corner, label, *([f"--bar={self.bar}"] if self.bar else []), stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=env)
        return {"ok": True}

    async def _fit(self, proc, env, delays=(1.5, 2.5, 4)):
        """Sans gestionnaire de fenêtres, Chrome laisse parfois sa fenêtre 1 px trop petite
        (liseré en bas et à droite) : on recale position et taille dès qu'elle apparaît."""
        if not shutil.which("xdotool"):
            return
        w, h = self._size()
        for delay in delays:
            await asyncio.sleep(delay)
            if proc.returncode is not None:
                return
            try:
                p = await asyncio.create_subprocess_exec(
                    "xdotool", "search", "--onlyvisible", "--pid", str(proc.pid),
                    "windowmove", "%@", "0", "0", "windowsize", "%@", str(w), str(h),
                    stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=env)
                await asyncio.wait_for(p.wait(), 5)
            except (OSError, asyncio.TimeoutError):
                pass

    async def _watch(self, proc):
        await proc.wait()
        if self.proc is proc:            # fermée autrement que par close() : on prévient le shell
            self.proc = None
            await self._stop_corner()
            if self.on_closed:
                await self.on_closed()
            await self.warm()            # Chrome prêt pour la prochaine fois

    async def _stop_corner(self):
        c, self.corner = self.corner, None
        if c and c.returncode is None:
            c.terminate()
            try:
                await asyncio.wait_for(c.wait(), 2)
            except asyncio.TimeoutError:
                c.kill()

    async def close(self, rewarm: bool = True) -> dict:
        tid, self.target = self.target, None
        if tid:
            await self._stop_corner()
            try:
                # un lien a pu ouvrir une fenêtre de plus : elle resterait par-dessus l'interface
                for t in {tid} | (await self._targets() or set()):
                    await self._cdp("Target.closeTarget", {"targetId": t}, timeout=3)
            except Exception:                            # noqa: BLE001 — déjà fermée
                pass
            return {"ok": True}
        proc, self.proc = self.proc, None
        await self._stop_corner()
        if proc and proc.returncode is None:
            proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), 3)
            except asyncio.TimeoutError:
                proc.kill()
            if rewarm:
                asyncio.create_task(self.warm())
        return {"ok": True}

    async def shutdown(self):
        await self.close()
        if self.warm_proc and self.warm_proc.returncode is None:
            proc, self.warm_proc = self.warm_proc, None
            proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), 3)
            except asyncio.TimeoutError:
                proc.kill()

    @property
    def is_open(self) -> bool:
        return bool(self.target or (self.proc and self.proc.returncode is None))

    async def key(self, key: str):
        """Forward remote keys to the external window with xdotool."""
        if not (self.is_open and shutil.which("xdotool")):
            return
        keymap = {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "ok": "Return",
                  "back": "Escape", "scrollup": "Page_Up", "scrolldown": "Page_Down",
                  "playpause": "space", "fwd": "Right", "rew": "Left", "next": "shift+n",
                  "fullscreen": "f", "mute": "m", "tab": "Tab", "shifttab": "shift+Tab"}
        if key in keymap:
            await asyncio.create_subprocess_exec("xdotool", "key", keymap[key],
                                                 env={**os.environ, "DISPLAY": ":0"})


class Pointer:
    """Souris pilotée depuis le pavé tactile de la télécommande (xdotool).
    Les petits déplacements reçus (~30/s) sont cumulés et envoyés par paquets :
    un seul xdotool à la fois, jamais de file d'attente qui ferait traîner le pointeur."""

    def __init__(self, dev: bool):
        self.ok = bool(shutil.which("xdotool")) and os.name == "posix" and not dev
        self.dx = self.dy = 0.0
        self.busy = False
        self.env = {**os.environ, "DISPLAY": os.environ.get("DISPLAY", ":0")}

    async def _x(self, *args):
        try:
            p = await asyncio.create_subprocess_exec("xdotool", *args, stdout=asyncio.subprocess.DEVNULL,
                                                     stderr=asyncio.subprocess.DEVNULL, env=self.env)
            await asyncio.wait_for(p.wait(), 2)
        except (OSError, asyncio.TimeoutError):
            pass

    async def move(self, dx: float, dy: float):
        if not self.ok:
            return
        self.dx += dx
        self.dy += dy
        if self.busy:
            return
        self.busy = True
        try:
            while abs(self.dx) >= 1 or abs(self.dy) >= 1:
                mx, my = int(self.dx), int(self.dy)
                self.dx -= mx
                self.dy -= my
                await self._x("mousemove_relative", "--", str(mx), str(my))
        finally:
            self.busy = False

    # lecteur officiel de la RTS : ses propres raccourcis clavier (P : lecture/pause, ◀ −10 s, ▶ +30 s)
    EMBED_KEYS = {"toggle": "p", "left": "Left", "right": "Right"}
    EMBED_ENTER = {"first": ("Tab", "Tab", "Tab"), "next": ("Tab",), "prev": ("shift+Tab",)}

    async def embed_key(self, name: str, enter: str = "") -> bool:
        """Touche envoyée au lecteur intégré, qui a le clavier à cet instant. enter : d'abord Tab, pour choisir
        l'un de ses boutons (il n'écoute pas sans cela)."""
        if not self.ok or name not in self.EMBED_KEYS:
            return False
        await self._x("key", "--delay", "25", *self.EMBED_ENTER.get(enter, ()), self.EMBED_KEYS[name])
        return True

    async def click(self, button: int = 1):
        if self.ok and button in (1, 2, 3):
            await self._x("click", str(button))

    async def scroll(self, steps: int):
        if self.ok and steps:
            await self._x("click", "--repeat", str(min(abs(steps), 10)), "4" if steps < 0 else "5")
