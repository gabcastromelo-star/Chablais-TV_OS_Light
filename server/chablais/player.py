"""mpv controller (JSON IPC over a UNIX socket) and external browser window.

The shell uses its own HTML5 player whenever it can.  For high bitrate YouTube,
HLS television or exotic containers on the iMac, the server spawns mpv full
screen with a themed Lua OSC and relays remote-control commands to it.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

from aiohttp import ClientSession, ClientTimeout

SOCK = "/tmp/chablais-mpv.sock"
CDP_PORT = 9223                  # Chrome « prêt à l'emploi » : pilotage local (127.0.0.1) par le serveur
HERE = Path(__file__).resolve().parent


class MpvPlayer:
    def __init__(self, on_state, dev: bool):
        self.on_state = on_state
        self.dev = dev
        self.available = bool(shutil.which("mpv")) and os.name == "posix" and not dev
        self.proc: asyncio.subprocess.Process | None = None
        self.state = {"active": False}
        self._writer = None
        self._req = 0
        self._mock_task = None

    async def play(self, url: str, title: str = "", kind: str = "video",
                   ytdl: bool = False, quality: int = 720, start: float = 0) -> dict:
        await self.stop()
        self.state = {"active": True, "url": url, "title": title, "kind": kind,
                      "pos": start, "duration": None, "paused": False, "started": time.time()}
        if not self.available:
            self._mock_task = asyncio.create_task(self._mock_loop())
            await self.on_state(self.state)
            return {"ok": True, "simulated": True}
        w, h = screen_size()
        args = ["mpv", "--fs", f"--geometry={w}x{h}+0+0", "--force-window=immediate", "--keep-open=no",
                "--input-ipc-server=" + SOCK, "--osc=no", "--osd-bar=no",
                f"--script={HERE / 'mpv' / 'chablais-osc.lua'}",
                f"--input-conf={HERE / 'mpv' / 'input.conf'}",
                # décodage : matériel si dispo (VA-API), sinon logiciel sur les 2 cœurs
                "--hwdec=auto-safe", "--vd-lavc-threads=0", "--vd-lavc-dr=yes",
                # tampon : 30 s devant, peu derrière (RAM limitée)
                "--cache=yes", "--cache-secs=30", "--demuxer-max-bytes=48MiB", "--demuxer-max-back-bytes=8MiB",
                "--demuxer-readahead-secs=20",
                # image : mise à l'échelle nette et peu coûteuse, synchro sur l'audio, saute des images plutôt que de décrocher
                "--scale=spline36", "--cscale=bilinear", "--dscale=mitchell", "--dither-depth=auto",
                "--video-sync=audio", "--framedrop=vo", "--interpolation=no",
                "--audio-buffer=0.3", "--volume-max=130",
                f"--force-media-title={title}", f"--start={start}",
                # mpv 0.35 (Debian 12) : --background prend directement une couleur
                # (la syntaxe --background=color + --background-color date de mpv 0.38 et ferait quitter mpv)
                "--background=#0b1a12",
                "--sub-auto=fuzzy", "--alang=fr,fre,fra,en", "--slang=fr,fre,fra",
                # sous-titres désactivés au départ : on les choisit avec ↑ (la vitesse avec ↓)
                "--sid=no"]
        if kind == "audio":
            args += ["--no-video"]
        if quality >= 1080:
            # 1080p en logiciel sur Core 2 Duo : on allège le filtre de boucle H.264 des images non référencées
            # (perte invisible, ~20 % de CPU en moins) et une mise à l'échelle plus simple
            args += ["--vd-lavc-skiploopfilter=nonref", "--scale=bilinear"]
        if ytdl:
            # la définition choisie d'abord (sans dépasser), puis H.264 (décodage le plus léger),
            # puis 30 images/s à définition égale. Pas d'AV1 (trop lourd) ; le VP9 ne sert que
            # quand rien d'autre n'atteint la définition demandée (1440p).
            q = quality
            args += [f"--ytdl-format=bv*[height<={q}][vcodec!^=av01]+ba/b[height<={q}]/b",
                     f"--ytdl-raw-options-append=format-sort=res:{q},vcodec:h264,fps:30,acodec:aac"]
        if ytdl:
            args += ["--ytdl-raw-options-append=sub-langs=fr.*,en.*,pt.*", "--ytdl-raw-options-append=write-subs=",
                     "--ytdl-raw-options-append=write-auto-subs="]
        args.append(url)
        # journal de la dernière lecture (diagnostic : vidéo YouTube qui ne se charge pas…)
        try:
            log = open("/tmp/chablais-mpv.log", "wb")
        except OSError:
            log = asyncio.subprocess.DEVNULL
        self._t0 = time.time()
        self.proc = await asyncio.create_subprocess_exec(*args, stdout=log, stderr=log)
        if log is not asyncio.subprocess.DEVNULL:
            log.close()
        asyncio.create_task(self._watch())
        await self.on_state(self.state)
        return {"ok": True}

    async def _watch(self):
        for _ in range(50):
            await asyncio.sleep(0.1)
            if os.path.exists(SOCK):
                break
        try:
            reader, self._writer = await asyncio.open_unix_connection(SOCK)
            for i, prop in enumerate(("time-pos", "duration", "pause", "media-title")):
                await self._send({"command": ["observe_property", i + 1, prop]})
            last = 0.0
            while True:
                line = await reader.readline()
                if not line:
                    break
                msg = json.loads(line)
                if msg.get("event") == "property-change":
                    name, val = msg["name"], msg.get("data")
                    key = {"time-pos": "pos", "pause": "paused", "media-title": "title"}.get(name, name)
                    if val is not None:
                        self.state[key] = val
                    if name != "time-pos" or time.time() - last > 1:
                        last = time.time()
                        await self.on_state(self.state)
        except (OSError, ValueError):
            pass
        code = None
        if self.proc:
            code = await self.proc.wait()
        played = (self.state.get("pos") or 0) > 2
        quick = time.time() - getattr(self, "_t0", 0) < 12
        self.proc, self._writer = None, None
        self.state = {"active": False}
        # mpv reparti tout de suite sans rien lire (option refusée, flux introuvable…) : on dit pourquoi,
        # l'interface repasse alors sur le lecteur intégré quand elle le peut
        if quick and not played and code not in (0, None, -15, 4):
            self.state["error"] = self._log_error()
        await self.on_state(self.state)

    @staticmethod
    def _log_error() -> str:
        try:
            lines = open("/tmp/chablais-mpv.log", errors="replace").read().replace("\r", "\n").splitlines()
        except OSError:
            return "mpv s'est arrêté"
        for ln in reversed(lines):
            if re.search(r"error|failed|fatal|unable|403|404", ln, re.I) and "XDG_RUNTIME" not in ln and "VDPAU" not in ln:
                return re.sub(r"^\[[^\]]+\]\s*", "", ln.strip())[:160]
        return "mpv s'est arrêté"

    async def _send(self, payload):
        if self._writer:
            self._writer.write((json.dumps(payload) + "\n").encode())
            await self._writer.drain()

    async def command(self, cmd: str, value=None) -> dict:
        if not self.state.get("active"):
            return {"ok": False}
        if not self.available:
            return await self._mock_command(cmd, value)
        mapping = {
            "toggle": ["cycle", "pause"], "pause": ["set_property", "pause", True],
            "play": ["set_property", "pause", False], "seek": ["seek", value or 10, "relative"],
            "seek_abs": ["seek", value or 0, "absolute"], "stop": ["quit"],
            "volume": ["set_property", "volume", value], "osd": ["script-message", "chablais-osc-show"],
            "sub_cycle": ["script-message", "chablais-sub-cycle"], "speed_cycle": ["script-message", "chablais-speed-cycle"],
            "speed": ["script-message", "chablais-speed-set", str(value or 1)],
        }
        if cmd in mapping:
            await self._send({"command": mapping[cmd]})
        return {"ok": True}

    async def stop(self):
        if self._mock_task:
            self._mock_task.cancel()
            self._mock_task = None
        if self.proc and self.proc.returncode is None:
            await self._send({"command": ["quit"]})
            try:
                await asyncio.wait_for(self.proc.wait(), 3)
            except asyncio.TimeoutError:
                self.proc.kill()
        if self.state.get("active"):
            self.state = {"active": False}
            await self.on_state(self.state)

    # ---- simulation used in dev mode
    async def _mock_loop(self):
        self.state["duration"] = 600 if self.state["kind"] == "video" else None
        while True:
            await asyncio.sleep(1)
            if not self.state.get("paused"):
                self.state["pos"] = (self.state.get("pos") or 0) + 1
            await self.on_state(self.state)

    async def _mock_command(self, cmd, value):
        if cmd == "toggle":
            self.state["paused"] = not self.state.get("paused")
        elif cmd == "seek":
            self.state["pos"] = max(0, (self.state.get("pos") or 0) + (value or 10))
        elif cmd == "stop":
            await self.stop()
            return {"ok": True}
        await self.on_state(self.state)
        return {"ok": True, "simulated": True}


def screen_size() -> tuple[int, int]:
    """Définition réelle de l'écran. Sans gestionnaire de fenêtres, ni Chrome ni mpv ne
    savent se mettre seuls en plein écran : on leur donne position et taille."""
    try:
        out = subprocess.run(["xrandr", "--current"], capture_output=True, text=True, timeout=5,
                             env={**os.environ, "DISPLAY": os.environ.get("DISPLAY", ":0")}).stdout
        m = re.search(r"current (\d+) x (\d+)", out)
        if m:
            return int(m.group(1)), int(m.group(2))
    except (OSError, subprocess.SubprocessError):
        pass
    return 1920, 1080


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
        self.dev = dev
        self.proc = None
        self.corner = None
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
        return [self.binary, f"--user-data-dir={self.PROFILE}", "--start-fullscreen", "--kiosk",
                "--window-position=0,0", f"--window-size={w},{h}", "--force-device-scale-factor=1",
                "--no-first-run", "--no-default-browser-check", "--disable-infobars",
                "--disable-session-crashed-bubble", "--autoplay-policy=no-user-gesture-required",
                "--password-store=basic", "--lang=fr", "--hide-scrollbars",
                "--enable-features=VaapiVideoDecoder",
                # pas de traduction ni de modèles téléchargés (traduction locale, IA embarquée)
                "--disable-features=Translate,TranslateUI,TranslationAPI,LanguageDetectionAPI,"
                "OptimizationGuideModelDownloading,OptimizationHintsFetching,OnDeviceModelService,MediaRouter"]

    @staticmethod
    def _env() -> dict:
        return {**os.environ, "DISPLAY": os.environ.get("DISPLAY", ":0")}

    # ------------------------------------------------------------ Chrome prêt à l'emploi
    async def warm(self):
        """Lance Chrome en arrière-plan sans fenêtre (appelé quelques secondes après le
        démarrage, puis après chaque fermeture inattendue)."""
        if not self.keep_warm or not self.available or (self.warm_proc and self.warm_proc.returncode is None):
            return
        if self.proc and self.proc.returncode is None:      # une fenêtre « à froid » tient le profil
            return
        w, h = screen_size()
        forget_window_placement(self.PROFILE)
        forget_passwords(self.PROFILE)
        try:
            self.warm_proc = await asyncio.create_subprocess_exec(
                *self._args(w, h), f"--remote-debugging-port={CDP_PORT}", "--remote-debugging-address=127.0.0.1",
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
        w, h = screen_size()
        before = await self._targets()
        if before is None:
            return False
        try:
            # Fenêtre « application » (sans onglets ni barre d'adresse) : Chrome relancé avec
            # --app transmet la demande au Chrome déjà ouvert (même profil) puis se termine ;
            # pas de démarrage à froid. Une fenêtre créée par CDP serait un Chrome normal.
            p = await asyncio.create_subprocess_exec(
                *self._args(w, h), f"--app={url}",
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
        asyncio.create_task(self._fit(self.warm_proc, w, h, self._env(), (0.3, 1.2, 3)))
        asyncio.create_task(self._watch_target(tid))
        return True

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
    async def open(self, url: str, name: str = "") -> dict:
        await self.close()
        if not self.available:
            return {"ok": False, "simulated": True}
        env = self._env()
        if not await self._open_warm(url):
            # démarrage à froid (premier lancement, Chrome prêt indisponible)
            w, h = screen_size()
            if self.warm_proc and self.warm_proc.returncode is None:
                self.warm_proc.terminate()
                self.warm_proc = None
            forget_window_placement(self.PROFILE)
            self.proc = await asyncio.create_subprocess_exec(
                *self._args(w, h), f"--app={url}",
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=env)
            proc = self.proc
            asyncio.create_task(self._fit(proc, w, h, env))
            asyncio.create_task(self._watch(proc))
        corner = shutil.which("chablais-corner")
        if corner:
            label = name or service_name(url)
            self.corner = await asyncio.create_subprocess_exec(
                corner, label, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=env)
        return {"ok": True}

    async def _fit(self, proc, w, h, env, delays=(1.5, 2.5, 4)):
        """Sans gestionnaire de fenêtres, Chrome laisse parfois sa fenêtre 1 px trop petite
        (liseré en bas et à droite) : on recale position et taille dès qu'elle apparaît."""
        if not shutil.which("xdotool"):
            return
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

    async def close(self) -> dict:
        tid, self.target = self.target, None
        if tid:
            await self._stop_corner()
            try:
                await self._cdp("Target.closeTarget", {"targetId": tid}, timeout=3)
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

    async def click(self, button: int = 1):
        if self.ok and button in (1, 2, 3):
            await self._x("click", str(button))

    async def scroll(self, steps: int):
        if self.ok and steps:
            await self._x("click", "--repeat", str(min(abs(steps), 10)), "4" if steps < 0 else "5")
