"""aiohttp application: static shell/remote, REST API and WebSocket hub."""
from __future__ import annotations

import asyncio
import io
import ipaddress
import json
import logging
import re
import os
import socket
import time
from pathlib import Path
from urllib.parse import urlsplit

from aiohttp import ClientSession, ClientTimeout, WSMsgType, web

from . import __version__, feeds
from .config import DEFAULTS, JsonStore
from .media import Media
from .hotkeys import MediaKeys
from .player import ExternalBrowser, Pointer
from .searx import LocalSearch
from .sleeptest import SleepTest
from .system import lan_ip, make_system
from .youtube import YouTube, clean_vtt
from .broadcasters import RTP, SRG
from .installer import Installer
from .updater import Updater
from .audio import Audio
from .cast import AirPlay, Uploads
from .boottime import BootTimes

log = logging.getLogger("chablais")
ROOT = Path(__file__).resolve().parents[2]          # repository / install root


def _find_dir(name: str) -> Path:
    for base in (ROOT, Path("/opt/chablais")):
        if (base / name).is_dir():
            return base / name
    return ROOT / name


class Hub:
    """Tracks WebSocket peers. Shells render the UI, remotes send input."""

    def __init__(self):
        self.peers: dict[web.WebSocketResponse, dict] = {}

    def of(self, role):
        return [ws for ws, meta in self.peers.items() if meta["role"] == role]

    async def send(self, ws, msg: dict):
        try:
            await ws.send_str(json.dumps(msg, ensure_ascii=False))
        except (ConnectionResetError, RuntimeError):
            pass

    async def broadcast(self, msg: dict, role: str | None = None, exclude=None):
        targets = [ws for ws, m in self.peers.items() if (role is None or m["role"] == role) and ws is not exclude]
        await asyncio.gather(*(self.send(ws, msg) for ws in targets))


RESET_FILES = ("settings.json", "search.json", "youtube.json", "remote-tokens.json", "airplay.register")


def finish_reset(data_dir: Path):
    """« Réinitialiser la TV » : fait au démarrage suivant, avant que quoi que ce soit ne relise ces fichiers.
    Les profils de Chromium et de Chrome sont effacés de la même façon par chablais-session."""
    flag = data_dir / "reinitialiser"
    if not flag.exists():
        return
    for f in RESET_FILES:
        (data_dir / f).unlink(missing_ok=True)
    flag.unlink(missing_ok=True)
    log.info("TV réinitialisée")


def create_app(dev: bool = False, port: int = 8080) -> web.Application:
    data_dir = Path(os.environ.get("CHABLAIS_DATA") or
                    (ROOT / "server" / ".devstate" if dev else "/var/lib/chablais"))
    data_dir.mkdir(parents=True, exist_ok=True)
    finish_reset(data_dir)
    cfg = JsonStore(data_dir / "settings.json", DEFAULTS)
    search_store = JsonStore(data_dir / "search.json", {"key": ""})
    ytlib = JsonStore(data_dir / "youtube.json", {"subscriptions": [], "history": [], "searches": []})

    if dev:
        from . import devdata
        media_root = data_dir / "media"
        devdata.ensure(media_root)
        home = media_root
    else:
        home = Path(os.environ.get("CHABLAIS_HOME", "/home/chablais"))
    roots = {
        "videos": [home / "Vidéos", home / "Videos"],
        "music": [home / "Musique", home / "Music"],
        "photos": [home / "Images", home / "Pictures"],
    }
    browse = [("Dossier personnel", home), ("Clés USB & disques", Path("/media"))]
    for kind in roots:
        roots[kind].append(Path("/media"))

    app = web.Application(client_max_size=4 * 1024 ** 2)
    hub = Hub()
    system = make_system(dev)
    audio = Audio(system, cfg)
    yt = YouTube()
    media = Media(roots, browse)
    state = {"shell": {}, "volume": None, "shell_ready": 0.0, "asleep": False, "power_key": 0.0}

    async def on_browser_closed():
        await hub.broadcast({"type": "browser_closed"}, role="shell")

    browser = ExternalBrowser(dev, on_browser_closed)
    pointer = Pointer(dev)
    local_search = LocalSearch(data_dir, dev)
    boot_times = BootTimes(data_dir, dev)

    async def on_media_key(name):
        if name in ("volup", "voldown", "mute"):
            # touche volume d'un clavier (jamais de la télécommande infrarouge, exclue) : le
            # shell la reçoit aussi et la prendrait pour le + / − de l'Apple Remote (↑ ↓)
            await hub.broadcast({"type": "kbd_volume"}, role="shell")
        if name == "volup":
            await apply_volume(delta=5)
        elif name == "voldown":
            await apply_volume(delta=-5)
        elif name == "mute":
            await apply_volume(toggle_mute=True)
        elif name == "back" and airplay.active:
            # Échap / Menu / clic droit pendant une recopie AirPlay : on la coupe
            await airplay.disconnect()
        elif name == "power":
            await power_button()

    async def close_external():
        """Netflix, recopie… recouvrent l'interface : on les ferme."""
        if airplay.active:
            await airplay.disconnect()
        if browser.is_open:
            await browser.close()
            await hub.broadcast({"type": "browser_closed"}, role="shell")

    async def power_button():
        """Bouton d'alimentation : le menu d'extinction, jamais une extinction directe. (Appui long :
        extinction par systemd-logind puis par le matériel, même si ce serveur ne répond plus.)"""
        now = time.monotonic()
        # l'appui qui sort l'ordinateur de veille n'est pas une demande de menu ; un même appui peut
        # aussi arriver par deux périphériques ; une installation en cours ne s'interrompt pas
        if state["asleep"] or now - state["power_key"] < 1 or installer.status["state"] == "running":
            return
        state["power_key"] = now
        await system.screen_on()
        if not hub.of("shell"):                # interface absente : le bouton doit rester utile
            await apply_power("poweroff")
            return
        await close_external()
        await hub.broadcast({"type": "power_menu"}, role="shell")

    async def apply_keyboard(wait: float = 0):
        await asyncio.sleep(wait)
        await system.set_keyboard(cfg.data["keyboard"])

    # un clavier branché plus tard prend la disposition par défaut de X : on remet celle choisie
    media_keys = MediaKeys(on_media_key, dev, lambda: apply_keyboard(2))

    async def on_airplay(st):
        await hub.broadcast({"type": "cast", "airplay": st})

    async def on_airplay_pin(code):
        # code à saisir sur un nouvel iPhone / iPad / Mac : affiché en grand sur la TV
        await hub.broadcast({"type": "airplay_pin", "pin": code}, role="shell")
    airplay = AirPlay(on_airplay, dev, on_pin=on_airplay_pin)
    airplay.reg = data_dir / "airplay.register"   # appareils autorisés : privé, jamais affiché

    def ap_pin():
        # comme une Apple TV : code au hasard propre à chaque appareil, demandé une seule fois
        return bool(cfg.data.get("remote_lock", True))
    uploads = Uploads(home)

    async def startup(app_):
        app_["http"] = ClientSession()

        async def read_volume():
            state["volume"] = await audio.restore()
        # PipeWire peut tarder au premier démarrage : ne pas retarder l'interface
        app_["volume_task"] = asyncio.create_task(read_volume())
        media_keys.start()
        await installer.resume()
        if installer.auto:
            app_["maj_task"] = asyncio.create_task(installer.run_auto(lambda: system.power("reboot")))
        start_extras(180)     # sur un disque lent, rien ne doit se charger en même temps que l'accueil
        app_["reboot_task"] = asyncio.create_task(updater.finish_reboot(lambda: system.power("reboot")))

    async def extras(wait: float):
        # rien de tout cela n'est nécessaire à l'accueil : après lui, pour ne pas le ralentir
        end = time.time() + wait
        while not state["shell_ready"] and time.time() < end:
            await asyncio.sleep(0.5)
        await yt.preload()
        if cfg.data.get("airplay", True):
            await airplay.start(cfg.data.get("device_name"), ap_pin())
        await asyncio.sleep(20)
        if not installer.requested:
            browser.keep_warm = cfg.data.get("browser_warm", True)
            await browser.warm()
        await local_search.keep_installed()

    def start_extras(wait: float = 0):
        stop_extras()
        app["extras_task"] = asyncio.create_task(extras(wait))

    def stop_extras():
        if app.get("extras_task"):
            app["extras_task"].cancel()

    async def cleanup(app_):
        await app_["http"].close()
        # tout en même temps : l'extinction attend la fin de ce ménage
        await asyncio.gather(airplay.stop(), media_keys.stop(), browser.shutdown(), local_search.stop(), return_exceptions=True)

    app.on_startup.append(startup)
    app.on_cleanup.append(cleanup)

    def http():
        return app["http"]

    def remote_url():
        host = lan_ip()
        return f"http://{host}:{port}/remote"

    # ---------------------------------------------------------------- code des téléphones
    # Les appareils du réseau (téléphones) doivent saisir le code affiché sur la TV ; ils
    # reçoivent alors un jeton durable (cookie). La TV elle-même (127.0.0.1) n'est jamais
    # concernée. Le QR code affiché sur la TV contient le code : le scanner suffit.
    import secrets
    if not re.fullmatch(r"\d{4}", str(cfg.data.get("remote_pin") or "")):
        cfg.set("remote_pin", f"{secrets.randbelow(10000):04d}")
    tokens_file = data_dir / "remote-tokens.json"
    try:
        tokens = set(json.loads(tokens_file.read_text()))
    except (OSError, ValueError):
        tokens = set()
    attempts: dict[str, list[float]] = {}
    COOKIE = "chablais_remote"

    def save_tokens():
        tokens_file.write_text(json.dumps(sorted(tokens)))
        try:
            os.chmod(tokens_file, 0o600)
        except OSError:
            pass

    def is_local(req) -> bool:
        return (req.remote or "") in ("127.0.0.1", "::1", "localhost") or (req.remote or "").startswith("127.")

    def paired(req) -> bool:
        return (not cfg.data.get("remote_lock", True) or is_local(req)
                or req.cookies.get(COOKIE, "") in tokens)

    def pair_url(view: str = "") -> str:
        parts = [view] if view else []
        if cfg.data.get("remote_lock", True):
            parts.append(f"pin={cfg.data['remote_pin']}")
        return remote_url() + "/" + ("#" + "&".join(parts) if parts else "")

    J = web.json_response

    async def body(req):
        try:
            return await req.json()
        except (ValueError, UnicodeDecodeError):
            return {}

    routes = web.RouteTableDef()

    @routes.get("/api/pair/status")
    async def pair_status(req):
        return J({"paired": paired(req), "locked": bool(cfg.data.get("remote_lock", True))})

    @routes.post("/api/pair")
    async def pair(req):
        ip = req.remote or "?"
        now = time.time()
        recent = [t for t in attempts.get(ip, []) if now - t < 60]
        if len(recent) >= 5:
            return J({"ok": False, "message": "Trop d'essais, patientez une minute"}, status=429)
        pin = str((await body(req)).get("pin") or "").strip()
        if not secrets.compare_digest(pin, str(cfg.data.get("remote_pin"))):
            attempts[ip] = recent + [now]
            return J({"ok": False, "message": "Code incorrect"}, status=403)
        attempts.pop(ip, None)
        tok = secrets.token_urlsafe(24)
        tokens.add(tok)
        save_tokens()
        await hub.broadcast({"type": "toast", "text": "Nouveau téléphone autorisé", "icon": "phone"}, role="shell")
        resp = J({"ok": True})
        resp.set_cookie(COOKIE, tok, max_age=10 * 365 * 86400, httponly=True, samesite="Lax", path="/")
        return resp

    @routes.post("/api/pair/reset")
    async def pair_reset(req):
        # nouveau code, et tous les téléphones doivent le saisir à nouveau
        if not is_local(req):
            raise web.HTTPForbidden()
        cfg.set("remote_pin", f"{secrets.randbelow(10000):04d}")
        tokens.clear()
        save_tokens()
        try:
            airplay.reg.unlink()           # les iPhone devront aussi saisir un nouveau code
        except OSError:
            pass
        if cfg.data.get("airplay", True):
            await airplay.restart(cfg.data.get("device_name"), ap_pin())
        for ws in hub.of("remote"):
            await ws.close(code=4401)
        await hub.broadcast({"type": "config", "config": cfg.data}, role="shell")
        return J(cfg.data)

    @routes.get("/api/pair/url")
    async def pair_url_api(req):
        if not is_local(req):
            raise web.HTTPForbidden()
        return J({"url": pair_url(re.sub(r"[^a-z]", "", req.query.get("view", "")))})

    # ---------------------------------------------------------------- core
    @routes.get("/api/state")
    async def api_state(req):
        return J({"version": __version__, "dev": dev, "mock": system.mock, "hostname": socket.gethostname(),
                  "remote_url": remote_url(), "remotes": len(hub.of("remote")), "config": cfg.data,
                  "external_browser": browser.available, "drm": browser.drm, "yt": yt.available,
                  "media_keys": media_keys.enabled, "airplay": airplay.status(),
                  "volume": state["volume"] or await audio.get_volume(),
                  "live": installer.live, "install_mode": installer.requested,
                  "sleep_test": {"available": sleep_test.available(), "pending": bool(sleep_test.test)}})

    # chablais-session vérifie que l'interface s'est bien affichée après le lancement du moteur web
    @routes.post("/api/shell/ready")
    async def api_shell_ready(req):
        first = not state["shell_ready"]
        state["shell_ready"] = time.time()
        asyncio.create_task(apply_keyboard())
        if first and boot_times.pending:
            boot_times.shown()
        return J({"ok": True})

    @routes.get("/api/shell/ready")
    async def api_shell_ready_get(req):
        return web.Response(text=str(int(state["shell_ready"])))

    @routes.get("/api/config")
    async def api_config(req):
        return J(cfg.data)

    @routes.post("/api/config")
    async def api_config_set(req):
        patch = await body(req)
        if "remote" in patch:
            await hub.broadcast({"type": "remote_config", "config": {**cfg.data["remote"], **patch["remote"]}})
        data = cfg.update(patch)
        await hub.broadcast({"type": "config", "config": data})
        if "keyboard" in patch:
            await apply_keyboard()
        if "browser_warm" in patch:
            browser.keep_warm = bool(patch["browser_warm"])
            if patch["browser_warm"]:
                asyncio.create_task(browser.warm())
            elif not browser.is_open:
                await browser.shutdown()
        if "airplay" in patch or "device_name" in patch or "remote_lock" in patch:
            if data.get("airplay", True):
                await airplay.restart(data.get("device_name"), ap_pin())
            else:
                await airplay.stop()
        return J(data)

    # ---------------------------------------------------------------- projection depuis le téléphone
    @routes.get("/api/cast/status")
    async def cast_status(req):
        return J({"airplay": airplay.status(), "enabled": cfg.data.get("airplay", True)})

    @routes.post("/api/cast/forget")
    async def cast_forget(req):
        # efface les appareils AirPlay autorisés (liste jamais affichée) : chacun recevra un nouveau code
        if not is_local(req):
            raise web.HTTPForbidden()
        try:
            airplay.reg.unlink()
        except OSError:
            pass
        if cfg.data.get("airplay", True):
            await airplay.restart(cfg.data.get("device_name"), ap_pin())
        return J({"ok": True})

    @routes.post("/api/cast/stop")
    async def cast_stop(req):
        return J({"ok": await airplay.disconnect()})

    @routes.post("/api/cast/layout")
    async def cast_layout(req):
        b = await body(req)
        if b.get("full", True):
            await airplay.place(None)
        else:
            try:
                x, y, w, h = (max(0, int(b[k])) for k in ("x", "y", "w", "h"))
            except (KeyError, TypeError, ValueError):
                raise web.HTTPBadRequest()
            if w < 160 or h < 90:
                raise web.HTTPBadRequest()
            await airplay.place((x, y, w, h))
        return J(airplay.status())

    @routes.post("/api/cast/upload")
    async def cast_upload(req):
        # envoi en flux (multipart) : pas de limite client_max_size, 2 Go par fichier
        reader = await req.multipart()
        items = []
        while (part := await reader.next()) is not None:
            if part.filename:
                it = await uploads.save(part)
                if it:
                    items.append(it)
        if not items:
            return J({"ok": False, "message": "Aucune photo ni vidéo reconnue"}, status=400)
        await hub.broadcast({"type": "cast_media", "items": items}, role="shell")
        return J({"ok": True, "count": len(items)})

    @routes.post("/api/cast/link")
    async def cast_link(req):
        url = str((await body(req)).get("url") or "").strip()
        m = re.search(r"https?://\S+", url)
        if not m:
            return J({"ok": False, "message": "Lien invalide"}, status=400)
        await hub.broadcast({"type": "cast_link", "url": m.group(0)}, role="shell")
        return J({"ok": True})

    @routes.post("/api/config/reset")
    async def api_config_reset(req):
        section = (await body(req)).get("section")
        import copy
        if section and section in DEFAULTS:
            cfg.set(section, copy.deepcopy(DEFAULTS[section]))
            if section == "remote":
                await hub.broadcast({"type": "remote_config", "config": cfg.data["remote"]})
        await hub.broadcast({"type": "config", "config": cfg.data})
        return J(cfg.data)

    @routes.post("/api/system/reset")
    async def system_reset(req):
        """Réglages, historiques, téléphones reliés et comptes ouverts effacés au redémarrage. Les fichiers
        personnels, le réseau Wi-Fi et la version installée restent."""
        if not is_local(req):
            raise web.HTTPForbidden()
        if installer.status["state"] == "running" or (await updater.status()).get("state") == "running":
            return J({"ok": False, "message": "Attendez la fin de l'installation ou de la mise à jour"})
        if not dev:
            profiles = Path.home() / ".local/share/chablais"
            profiles.mkdir(parents=True, exist_ok=True)
            (profiles / ".reinitialiser").touch()
        (data_dir / "reinitialiser").touch()
        return J(await apply_power("reboot"))

    @routes.get("/api/system/sleep-test")
    async def sleep_test_get(req):
        return J(sleep_test.status())

    @routes.post("/api/system/sleep-test")
    async def sleep_test_do(req):
        """start, sleep (rend la main au réveil), answer {good}, keep {fix}, stop."""
        if not is_local(req):
            raise web.HTTPForbidden()
        b = await body(req)
        action, t, kept = b.get("action"), sleep_test.test, False
        if not sleep_test.available():
            return J({"ok": False, "message": "Test inutile sur cet ordinateur"})
        if action == "start":
            if installer.status["state"] == "running" or (await updater.status()).get("state") == "running":
                return J({"ok": False, "message": "Attendez la fin de l'installation ou de la mise à jour"})
            sleep_test.start()
        elif action == "sleep" and t and t["phase"] == "ready":
            await asyncio.shield(sleep_test.sleep(lambda: apply_power("suspend")))
        elif action == "answer" and t and t["phase"] == "asked":
            kept = sleep_test.answer(b.get("good") is True)
        elif action == "keep":
            sleep_test.keep(b.get("fix"))
        elif action == "stop":
            sleep_test.stop()
        else:
            return J({**sleep_test.status(), "ok": False, "message": "Action impossible"})
        return J({**sleep_test.status(), "kept": kept})

    @routes.get("/api/qr.svg")
    async def api_qr(req):
        data = req.query.get("data") or pair_url()
        if not is_local(req):
            raise web.HTTPForbidden()
        try:
            import qrcode
            import qrcode.image.svg
            img = qrcode.make(data, image_factory=qrcode.image.svg.SvgPathImage, border=1, box_size=10)
            buf = io.BytesIO()
            img.save(buf)
            return web.Response(body=buf.getvalue(), content_type="image/svg+xml",
                                headers={"Cache-Control": "no-cache"})
        except Exception as exc:  # library missing
            log.warning("QR unavailable: %s", exc)
            svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" '
                   'height="200" fill="#fff"/><text x="100" y="105" font-size="12" text-anchor="middle">'
                   'QR indisponible</text></svg>')
            return web.Response(text=svg, content_type="image/svg+xml")

    # ---------------------------------------------------------------- system
    @routes.get("/api/system/info")
    async def sys_info(req):
        return J({**await system.info(), "times": boot_times.read()})

    @routes.get("/api/system/stats")
    async def sys_stats(req):
        return J(await system.stats())

    @routes.get("/api/system/volume")
    async def vol_get(req):
        return J(await audio.get_volume())

    async def apply_volume(level=None, delta=None, mute=None, toggle_mute=False):
        if toggle_mute:
            mute = not (await audio.get_volume())["muted"]
        state["volume"] = await audio.set_volume(level, delta, mute)
        await hub.broadcast({"type": "volume", "volume": state["volume"]})
        return state["volume"]

    @routes.post("/api/system/volume")
    async def vol_set(req):
        b = await body(req)
        return J(await apply_volume(b.get("level"), b.get("delta"), b.get("mute"), b.get("toggle_mute", False)))

    @routes.get("/api/system/audio")
    async def audio_get(req):
        return J(await audio.info())

    @routes.post("/api/system/audio")
    async def audio_set(req):
        res = await audio.set(await body(req))
        if res.get("ok") and res["volume"] != state["volume"]:
            state["volume"] = res["volume"]
            await hub.broadcast({"type": "volume", "volume": state["volume"]})
        return J(res)

    async def apply_power(action):
        await hub.broadcast({"type": "power", "action": action})
        if action == "poweroff":
            return await system.power(action)
        await asyncio.sleep(0.6)
        if action != "suspend":
            return await system.power(action)
        state["asleep"] = True
        try:
            return await system.power(action)     # rend la main au réveil
        finally:
            await system.screen_on()
            await asyncio.sleep(2)
            state["asleep"] = False

    @routes.post("/api/system/power")
    async def power(req):
        return J(await apply_power((await body(req)).get("action", "")))

    @routes.get("/api/network/status")
    async def net_status(req):
        return J(await system.network_status())

    @routes.get("/api/network/wifi")
    async def net_scan(req):
        return J(await system.wifi_scan())

    @routes.post("/api/network/connect")
    async def net_connect(req):
        b = await body(req)
        return J(await system.wifi_connect(b.get("ssid", ""), b.get("password")))

    @routes.get("/api/display/modes")
    async def disp_modes(req):
        return J(await system.display_modes())

    @routes.post("/api/display/mode")
    async def disp_set(req):
        return J(await system.set_display_mode((await body(req)).get("mode", "")))

    # mise à jour du système : seulement depuis la TV
    updater = Updater(dev)

    @routes.get("/api/system/update/check")
    async def update_check(req):
        return J(await updater.check())

    @routes.get("/api/system/update")
    async def update_status(req):
        return J(await updater.status())

    @routes.post("/api/system/update")
    async def update_start(req):
        if not is_local(req):
            raise web.HTTPForbidden()
        if installer.live and not dev:
            return J({"ok": False, "message": "Installez d'abord Chablais OS sur le disque"})
        return J(await updater.start(full=bool((await body(req)).get("full"))))

    @routes.post("/api/system/update-ytdlp")
    async def upd(req):
        if system.mock:
            return J({"ok": True, "message": "yt-dlp à jour (simulation)"})
        from .system import run
        code, out = await run("/opt/chablais/venv/bin/pip", "install", "-U", "yt-dlp", timeout=240)
        return J({"ok": code == 0, "message": out.strip().splitlines()[-1] if out else ""})

    # effets « Complets » retirés : retour au choix automatique
    if cfg.data.get("effects") == "full":
        cfg.update({"effects": "auto"})
    # fond d'écran photo retiré : retour au fond par défaut, photo copiée supprimée
    if cfg.data.get("wallpaper") == "photo":
        cfg.update({"wallpaper": "aurore"})
    cfg.data.pop("wallpaper_photo", None)
    for f in ("wallpaper.jpg", "wallpaper.part"):
        try:
            (data_dir / f).unlink()
        except OSError:
            pass

    # ---------------------------------------------------------------- files / media
    @routes.get("/api/files/roots")
    async def files_roots(req):
        return J(media.list_roots())

    @routes.get("/api/files/list")
    async def files_list(req):
        res = media.list_dir(req.query.get("path", ""))
        return J(res) if res else J({"error": "Accès refusé"}, status=403)

    @routes.get("/api/files/raw")
    async def files_raw(req):
        p = media.resolve(req.query.get("path", ""))
        if not p or not p.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(p, headers={"Content-Type": media.mime(p), "Cache-Control": "max-age=3600"})

    @routes.get("/api/media/library")
    async def library(req):
        kind = req.query.get("kind", "videos")
        if kind not in ("videos", "music", "photos"):
            raise web.HTTPBadRequest()
        items = await asyncio.get_running_loop().run_in_executor(None, media.library, kind)
        return J(items)

    @routes.get("/api/media/cover")
    async def cover(req):
        res = media.cover(req.query.get("path", ""))
        if not res:
            raise web.HTTPNotFound()
        return web.Response(body=res[0], content_type=res[1] or "image/jpeg",
                            headers={"Cache-Control": "max-age=86400"})

    # ---------------------------------------------------------------- YouTube
    def yt_guard(fn):
        async def wrapper(req):
            if not yt.available:
                return J({"error": "yt-dlp n'est pas installé"}, status=503)
            try:
                return await fn(req)
            except Exception as exc:
                log.warning("youtube error: %s", exc)
                return J({"error": str(exc).splitlines()[0][:300]}, status=502)
        return wrapper

    @routes.get("/api/yt/home")
    @yt_guard
    async def yt_home(req):
        return J({"shelves": yt.shelves(), "subscriptions": ytlib.get("subscriptions"),
                  "history": ytlib.get("history")[:30]})

    @routes.get("/api/yt/shelf")
    @yt_guard
    async def yt_shelf(req):
        return J(await yt.shelf(req.query.get("id", "music")))

    @routes.get("/api/yt/shorts")
    @yt_guard
    async def yt_shorts(req):
        from .youtube import SHORTS
        return J({"topics": SHORTS, **await yt.shorts(req.query.get("topic", ""), req.query.get("channel", ""))})

    @routes.get("/api/yt/search")
    @yt_guard
    async def yt_search(req):
        q = req.query.get("q", "").strip()
        if not q:
            return J([])
        searches = [s for s in ytlib.get("searches") if s != q]
        ytlib.set("searches", [q] + searches[:14])
        return J(await yt.search(q, int(req.query.get("limit", 30))))

    @routes.get("/api/yt/suggest")
    async def yt_suggest(req):
        q = req.query.get("q", "")
        if not q:
            return J(ytlib.get("searches"))
        return J(await yt.suggest(http(), q))

    @routes.get("/api/yt/channel")
    @yt_guard
    async def yt_channel(req):
        return J(await yt.channel(req.query.get("id", "")))

    @routes.get("/api/yt/channel/tab")
    @yt_guard
    async def yt_channel_tab(req):
        return J(await yt.channel_tab(req.query.get("id", ""), req.query.get("tab", "")))

    @routes.get("/api/yt/playlist")
    @yt_guard
    async def yt_playlist(req):
        return J(await yt.playlist(req.query.get("id", "")))

    @routes.get("/api/sub")
    async def sub_proxy(req):
        """Sous-titres WebVTT relayés (même origine : la balise <track> l'exige)."""
        url = req.query.get("u", "")
        host = (urlsplit(url).hostname or "") if url.startswith("https://") else ""
        if not host.endswith(YT_HOSTS + (".rtp.pt",)):
            return web.Response(status=400)
        try:
            async with http().get(url, headers={"User-Agent": BROWSER_UA}, timeout=ClientTimeout(total=15)) as r:
                r.raise_for_status()
                text = await r.text()
        except Exception:
            return web.Response(status=502)
        if not text.lstrip().startswith("WEBVTT"):
            return web.Response(status=502)
        return web.Response(text=clean_vtt(text), content_type="text/vtt", headers={"Cache-Control": "max-age=3600"})

    @routes.get("/api/yt/video")
    @yt_guard
    async def yt_video(req):
        q = int(req.query.get("q", cfg.data.get("video_quality", 720)))
        return J(await yt.video(req.query.get("id", ""), q))

    YT_HOSTS = (".googlevideo.com", ".youtube.com", ".ytimg.com")
    PROXY_HOSTS = YT_HOSTS + (".akamaized.net", ".rtp.pt", ".srgssr.ch")
    BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

    def proxify(line: str, base: str = "") -> str:
        """Rewrites the URIs of an HLS playlist (absolute or relative to `base`)
        so that they go through /api/hlsproxy."""
        from urllib.parse import quote, urljoin
        def wrap(u):
            if re.match(r"^[a-z][a-z0-9+.-]*://", u, re.I) and not u.lower().startswith(("http://", "https://")):
                return u  # skd://, data:// … : laissés tels quels
            return "/api/hlsproxy?u=" + quote(urljoin(base, u), safe="")
        if line and not line.startswith("#"):
            return wrap(line.strip())
        return re.sub(r'URI="([^"]+)"', lambda m: 'URI="' + wrap(m.group(1)) + '"', line)

    def proxy_headers(host: str) -> dict:
        if any(host.endswith(h) for h in YT_HOSTS):
            return {"User-Agent": yt.http_headers.get("User-Agent", ""),
                    "Accept-Language": yt.http_headers.get("Accept-Language", "en-us,en;q=0.5")}
        hdrs = {"User-Agent": BROWSER_UA}
        if host.endswith(".rtp.pt"):
            hdrs.update({"Referer": "https://www.rtp.pt/", "Origin": "https://www.rtp.pt"})
        return hdrs

    CHUNK = 4 * 1024 * 1024

    async def chunked_media(req, url, headers, rng):
        """googlevideo refuses open-ended ranges: fetch bounded 4 MiB chunks and
        stitch them into one continuous response for the <video> element."""
        m = re.match(r"bytes=(\d+)-(\d*)", rng or "bytes=0-")
        start = int(m.group(1)) if m else 0
        want_end = int(m.group(2)) if m and m.group(2) else None
        async def fetch(a, b):
            return await http().get(url, headers={**headers, "Range": f"bytes={a}-{b}"}, timeout=None)
        first_end = start + CHUNK - 1 if want_end is None else min(want_end, start + CHUNK - 1)
        r = await fetch(start, first_end)
        # adresse toute neuve : YouTube répond 403 pendant les premières secondes, puis l'accepte
        for _ in range(5):
            if r.status != 403:
                break
            r.release()
            await asyncio.sleep(1)
            r = await fetch(start, first_end)
        if r.status not in (200, 206):
            r.release()
            raise web.HTTPBadGateway(text=f"upstream {r.status}")
        total = None
        cr = r.headers.get("Content-Range", "")
        if "/" in cr and cr.rsplit("/", 1)[1].isdigit():
            total = int(cr.rsplit("/", 1)[1])
        end = (total - 1 if total else first_end) if want_end is None else min(want_end, (total or want_end + 1) - 1)
        hdrs = {"Content-Type": r.headers.get("Content-Type", "video/mp4"), "Accept-Ranges": "bytes",
                "Content-Length": str(end - start + 1)}
        if total:
            hdrs["Content-Range"] = f"bytes {start}-{end}/{total}"
        resp = web.StreamResponse(status=206 if (rng or total) else 200, headers=hdrs)
        await resp.prepare(req)
        pos = start
        try:
            while True:
                async for chunk in r.content.iter_chunked(64 * 1024):
                    await resp.write(chunk)
                    pos += len(chunk)
                r.release()
                if pos > end:
                    break
                r = await fetch(pos, min(end, pos + CHUNK - 1))
                if r.status not in (200, 206):
                    r.release()
                    break
        except (ConnectionResetError, asyncio.CancelledError):
            r.release()
            raise
        return resp

    @routes.get("/api/hlsproxy")
    async def hls_proxy(req):
        from urllib.parse import urlparse
        url = req.query.get("u", "")
        host = urlparse(url).hostname or ""
        if not any(host.endswith(h) for h in PROXY_HOSTS):
            raise web.HTTPForbidden()
        headers = proxy_headers(host)
        rng = req.headers.get("Range")
        # MP4 progressif (videoplayback?…) : découpé en plages de 4 Mo ; les segments HLS
        # (videoplayback/…/sq/n) se demandent tels quels, sans en-tête Range (sinon 403)
        if "/videoplayback?" in url and not host.startswith("manifest."):
            return await chunked_media(req, url, headers, rng)
        if rng:
            headers["Range"] = rng
        async with http().get(url, headers=headers, timeout=None) as r:
            ctype = r.headers.get("Content-Type", "")
            if r.status == 204:
                raise web.HTTPForbidden(text="geo-blocked")
            # playlist : d'après le type renvoyé ; l'extension seule trompe (les segments
            # YouTube se terminent aussi par …/file/seg.ts/…/index.m3u8)
            path = urlparse(url).path
            is_seg = "/file/seg.ts" in path or (ctype.startswith(("video/", "audio/")) and "mpegurl" not in ctype.lower())
            if not is_seg and ("mpegurl" in ctype.lower() or host.startswith("manifest.") or path.endswith(".m3u8")):
                text = await r.text()
                # base = adresse demandée telle quelle : aiohttp/yarl réécrit %3B en « ; », ce qui
                # fausse la résolution des segments relatifs de YouTube (…/index.m3u8/…/seg.ts)
                base = str(r.url) if r.history else url
                body_ = "\n".join(proxify(l, base) for l in text.splitlines()) + "\n"
                return web.Response(text=body_, content_type="application/vnd.apple.mpegurl")
            resp = web.StreamResponse(status=r.status, headers={k: v for k, v in r.headers.items()
                                      if k.lower() in ("content-type", "content-length", "content-range", "accept-ranges")})
            await resp.prepare(req)
            async for chunk in r.content.iter_chunked(64 * 1024):
                await resp.write(chunk)
            await resp.write_eof()
            return resp

    @routes.get("/api/yt/hls")
    async def yt_hls(req):
        """Master HLS playlist restricted to the configured maximum height."""
        q = int(req.query.get("q", cfg.data.get("video_quality", 720)))
        try:
            info = await yt.video(req.query.get("id", ""), q)
        except Exception as exc:
            return J({"error": str(exc)[:200]}, status=502)
        if not info.get("hls"):
            raise web.HTTPNotFound()
        async with http().get(info["hls"], timeout=15) as r:
            text = await r.text()
        lines = text.splitlines()
        variants = []          # (height, is_avc, inf_line, uri)
        head = []
        i = 0
        while i < len(lines):
            line = lines[i]
            if line.startswith("#EXT-X-STREAM-INF"):
                m = re.search(r"RESOLUTION=\d+x(\d+)", line)
                uri = lines[i + 1] if i + 1 < len(lines) else ""
                variants.append((int(m.group(1)) if m else 0, "avc1" in line, line, uri))
                i += 2
                continue
            if line.strip():
                head.append(line)
            i += 1
        pool = [v for v in variants if v[1]] or variants      # H.264 : le plus léger à décoder
        chosen = [v for v in pool if v[0] <= q] or sorted(pool)[:1]
        # à hauteur égale, garder la variante la moins fluide (30 i/s plutôt que 60 : moitié moins de CPU)
        def fps(v):
            m = re.search(r"FRAME-RATE=([\d.]+)", v[2])
            return float(m.group(1)) if m else 30.0
        best = {}
        for v in chosen:
            if v[0] not in best or fps(v) < fps(best[v[0]]):
                best[v[0]] = v
        chosen = [v for v in chosen if best[v[0]] is v]
        out = head + [x for v in chosen for x in (v[2], v[3])]
        out = [proxify(l) for l in out]
        return web.Response(text="\n".join(out) + "\n", content_type="application/vnd.apple.mpegurl",
                            headers={"Cache-Control": "no-cache"})

    @routes.post("/api/yt/history")
    async def yt_history(req):
        v = await body(req)
        if not v.get("id"):
            return J({"ok": False})
        hist = [h for h in ytlib.get("history") if h.get("id") != v["id"]]
        v["watched_at"] = time.time()
        ytlib.set("history", [v] + hist[:99])
        return J({"ok": True})

    @routes.post("/api/yt/subscribe")
    async def yt_sub(req):
        b = await body(req)
        subs = [s for s in ytlib.get("subscriptions") if s.get("id") != b.get("id")]
        if b.get("subscribe", True):
            subs.insert(0, {k: b.get(k) for k in ("id", "title", "avatar")})
        ytlib.set("subscriptions", subs)
        return J(subs)

    # ---------------------------------------------------------------- feeds
    # ------------------------------------------------------------ installation
    installer = Installer(dev, lambda m: hub.broadcast(m, role="shell"))
    sleep_test = SleepTest(data_dir, installer.live, dev)

    @routes.get("/api/install/disks")
    async def inst_disks(req):
        return J(await installer.disks())

    @routes.get("/api/install/status")
    async def inst_status(req):
        return J({**installer.status, "live": installer.live})

    @routes.post("/api/install/start")
    async def inst_start(req):
        b = await body(req)
        return J(await installer.start(b.get("disk", ""), b))

    # ------------------------------------------------------------ RTS / RTP
    rts = SRG(http, "rts")
    rtp = RTP(http)

    def guarded(fn):
        async def wrapper(req):
            try:
                return J(await fn(req))
            except Exception as exc:
                log.warning("broadcaster %s: %s", req.path, exc)
                return J({"error": str(exc)[:200]}, status=502)
        return wrapper

    routes.get("/api/rts/home")(guarded(lambda r: rts.home()))
    routes.get("/api/rts/topic")(guarded(lambda r: rts.topic(r.query.get("id", ""))))
    routes.get("/api/rts/search")(guarded(lambda r: rts.search(r.query.get("q", ""))))
    routes.get("/api/rts/shows")(guarded(lambda r: rts.shows()))
    routes.get("/api/rts/show")(guarded(lambda r: rts.show(r.query.get("urn", ""))))
    routes.get("/api/rts/resolve")(guarded(lambda r: rts.resolve(r.query.get("urn", ""))))
    routes.get("/api/rtp/channels")(guarded(lambda r: asyncio.sleep(0, rtp.channels())))
    routes.get("/api/rtp/live")(guarded(lambda r: rtp.live(r.query.get("id", ""))))
    routes.get("/api/rtp/programs")(guarded(lambda r: rtp.programs()))
    routes.get("/api/rtp/program")(guarded(lambda r: rtp.program(r.query.get("id", ""), r.query.get("slug", "-"))))
    routes.get("/api/rtp/episode")(guarded(lambda r: rtp.episode(r.query.get("path", ""))))

    @routes.get("/api/weather")
    async def weather(req):
        return J(await feeds.weather(http(), cfg.data["location"]))

    @routes.get("/api/geocode")
    async def geocode(req):
        return J(await feeds.geocode(http(), req.query.get("q", "")))

    @routes.get("/api/radio/top")
    async def radio_top(req):
        return J(await feeds.radio_top(http(), req.query.get("country", cfg.data["radio_country"])))

    @routes.get("/api/radio/search")
    async def radio_search(req):
        return J(await feeds.radio_search(http(), req.query.get("q", "")))

    @routes.get("/api/radio/tag")
    async def radio_tag(req):
        return J(await feeds.radio_tag(http(), req.query.get("tag", "jazz")))

    @routes.get("/api/iptv/channels")
    async def iptv(req):
        return J(await feeds.iptv(http(), cfg.data["iptv_playlist"]))

    @routes.get("/api/podcasts/top")
    async def pod_top(req):
        return J(await feeds.podcasts_top(http()))

    @routes.get("/api/podcasts/search")
    async def pod_search(req):
        return J(await feeds.podcasts_search(http(), req.query.get("q", "")))

    @routes.get("/api/podcasts/feed")
    async def pod_feed(req):
        url, pid = req.query.get("url"), req.query.get("id")
        try:
            if not url and pid:
                url = await feeds.podcast_lookup(http(), pid)
            if not url:
                return J({"error": "Flux introuvable"}, status=404)
            return J(await feeds.podcast_feed(http(), url))
        except Exception as exc:
            return J({"error": str(exc)[:200]}, status=502)

    @routes.get("/api/sports")
    async def api_sports(req):
        return J(await feeds.sports(http()))

    @routes.get("/api/news/20min")
    async def api_20min(req):
        try:
            return J(await feeds.news_20min(http(), req.query.get("section", ""), int(req.query.get("limit", 12))))
        except Exception as exc:
            return J({"error": str(exc)[:200]}, status=502)

    @routes.get("/api/browser/search")
    async def br_search(req):
        return J(await feeds.web_search(http(), req.query.get("q", ""), search_store.get("key", ""), local_search))

    @routes.post("/api/browser/prepare")
    async def br_prepare(req):
        """Le Navigateur vient de s'ouvrir : le moteur de recherche démarre pendant que l'on tape."""
        await local_search.start()
        return J({"ok": True})

    # clé de recherche : jamais renvoyée (la configuration, elle, est lisible par les téléphones)
    @routes.get("/api/browser/key")
    async def br_key(req):
        return J({"set": bool(search_store.get("key")), "local": local_search.available})

    @routes.post("/api/browser/key")
    async def br_key_set(req):
        key = str((await body(req)).get("key", "")).strip()
        if key:
            error = await feeds.check_search_key(http(), key)
            if error:
                return J({"ok": False, "message": error})
        search_store.set("key", key)
        return J({"ok": True, "set": bool(key)})

    @routes.get("/api/browser/read")
    async def br_read(req):
        try:
            return J(await feeds.read_page(http(), req.query.get("url", "")))
        except Exception as exc:
            return J({"error": str(exc)[:200]}, status=502)

    @routes.post("/api/browser/open")
    async def br_open(req):
        b = await body(req)
        res = await browser.open(b.get("url", ""), b.get("name", ""))
        if res.get("ok"):
            await hub.broadcast({"type": "browser_opened"}, role="shell")
        return J(res)

    @routes.post("/api/browser/close")
    async def br_close(req):
        was_open = browser.is_open
        res = await browser.close()
        if was_open:
            await on_browser_closed()
        return J(res)

    # ---------------------------------------------------------------- WebSocket
    @routes.get("/ws")
    async def ws_handler(req):
        ws = web.WebSocketResponse(heartbeat=20)
        await ws.prepare(req)
        # seule la TV peut se présenter comme l'interface
        role = req.query.get("role", "shell") if is_local(req) else "remote"
        name = req.query.get("name") or req.headers.get("User-Agent", "")[:40]
        hub.peers[ws] = {"role": role, "name": name, "since": time.time()}
        await hub.send(ws, {"type": "hello", "role": role, "config": cfg.data, "shell": state["shell"],
                            "volume": state["volume"]})
        await hub.broadcast({"type": "remotes", "count": len(hub.of("remote"))}, role="shell")
        try:
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    continue
                try:
                    data = json.loads(msg.data)
                except ValueError:
                    continue
                await handle_ws(ws, role, data)
        finally:
            hub.peers.pop(ws, None)
            await hub.broadcast({"type": "remotes", "count": len(hub.of("remote"))}, role="shell")
        return ws

    async def handle_ws(ws, role, data):
        t = data.get("type")
        if t in ("key", "text", "launch", "search", "backspace", "enter"):
            # input from a remote → forwarded to shells (and to an external window)
            if browser.is_open and t == "key":
                if data.get("key") == "home":
                    await browser.close()
                    await hub.broadcast({"type": "browser_closed"}, role="shell")
                else:
                    await browser.key(data.get("key"))
                    return
            await hub.broadcast(data, role="shell")
        elif t == "mouse":
            # pavé tactile de la télécommande : déplacement relatif, clic, défilement
            try:
                if data.get("click"):
                    await pointer.click(int(data.get("click")))
                elif data.get("scroll"):
                    await pointer.scroll(int(data.get("scroll")))
                else:
                    await pointer.move(float(data.get("dx", 0)), float(data.get("dy", 0)))
            except (TypeError, ValueError):
                pass
        elif t == "volume":
            await apply_volume(data.get("level"), data.get("delta"), data.get("mute"),
                               data.get("toggle_mute", False))
        elif t == "power":
            await apply_power(data.get("action", ""))
        elif t == "shell_state" and role == "shell":
            st = data.get("state", {})
            state["shell"] = {**state["shell"], **st} if data.get("merge") else {**{k: v for k, v in state["shell"].items() if k in ("apps", "playing")}, **st}
            await hub.broadcast({"type": "shell_state", "state": state["shell"]}, role="remote")
        elif t == "remote_config":
            cfg.update({"remote": data.get("config", {})})
            await hub.broadcast({"type": "remote_config", "config": cfg.data["remote"]})
            await hub.broadcast({"type": "config", "config": cfg.data}, role="shell")
        elif t == "toast":
            await hub.broadcast(data, role="shell")
        elif t == "buzz":
            await hub.broadcast({"type": "buzz"}, role="remote")
        elif t == "ping":
            await hub.send(ws, {"type": "pong"})

    app.add_routes(routes)

    # ---------------------------------------------------------------- static
    shell_dir, remote_dir = _find_dir("shell"), _find_dir("remote")

    async def index(req):
        return web.FileResponse(shell_dir / "index.html", headers={"Cache-Control": "no-cache"})

    async def remote_index(req):
        return web.FileResponse(remote_dir / "index.html", headers={"Cache-Control": "no-cache"})

    async def remote_redirect(req):
        raise web.HTTPFound("/remote/")

    app.router.add_get("/", index)
    app.router.add_get("/remote", remote_redirect)
    app.router.add_get("/remote/", remote_index)
    app.router.add_static("/remote/", remote_dir)
    app.router.add_static("/", shell_dir)

    @web.middleware
    async def phone_guard(req, handler):
        # page de la télécommande et appairage : libres ; tout le reste demande le code
        p = req.path
        # l'interface de la TV ne s'ouvre que sur la TV : un autre appareil qui tape son adresse, même
        # relié, arrive sur la télécommande
        if not is_local(req) and (".." in p or not (
                p.startswith(("/remote", "/api/", "/assets/")) or p in ("/ws", "/js/core/icons.js"))):
            raise web.HTTPFound("/remote/")
        if (p.startswith(("/remote", "/api/pair", "/assets/")) or p == "/js/core/icons.js") and p != "/api/pair/reset" or paired(req):
            return await handler(req)
        if p == "/ws":
            raise web.HTTPUnauthorized(text="code requis")
        if p.startswith("/api/"):
            return J({"error": "code requis", "pair": True}, status=401)
        raise web.HTTPFound("/remote/")

    # Pages web ouvertes sur la TV (navigateur, Disney+…) : elles parlent depuis 127.0.0.1,
    # adresse à laquelle le serveur fait confiance. On refuse donc :
    #  - un nom d'hôte inconnu (attaque par « DNS rebinding » : un site qui se fait passer
    #    pour la TV) ; seuls localhost, une adresse IP et les noms .local sont acceptés ;
    #  - une action (POST, websocket) envoyée par une page d'un autre site (Origin ≠ Host).
    def host_ok(host: str) -> bool:
        name = host.rsplit(":", 1)[0] if not host.endswith("]") else host
        name = name.strip("[]").lower().rstrip(".")
        if name in ("localhost", socket.gethostname().lower()) or name.endswith(".local"):
            return True
        try:
            ipaddress.ip_address(name)
            return True
        except ValueError:
            return False

    @web.middleware
    async def origin_guard(req, handler):
        if not host_ok(req.host or ""):
            raise web.HTTPForbidden(text="hôte refusé")
        if req.method not in ("GET", "HEAD", "OPTIONS") or req.path == "/ws":
            origin = req.headers.get("Origin")
            if origin is not None and urlsplit(origin).netloc.lower() != (req.host or "").lower():
                raise web.HTTPForbidden(text="origine refusée")
        return await handler(req)

    app.middlewares.append(origin_guard)
    app.middlewares.append(phone_guard)

    # fichiers de l'interface toujours revérifiés : sinon l'ancienne version reste affichée après une mise à jour
    @web.middleware
    async def revalidate(req, handler):
        resp = await handler(req)
        if not req.path.startswith(("/api/", "/ws")) and not resp.prepared:
            resp.headers["Cache-Control"] = "no-cache"
        return resp

    app.middlewares.append(revalidate)
    return app
