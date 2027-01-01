"""Moteur de recherche local du Navigateur (SearXNG, installé par `chablais-searxng`).

Démarré quand le Navigateur s'ouvre et arrêté après un quart d'heure sans recherche : il occupe une
centaine de Mo, à laisser à la vidéo le reste du temps. Il n'écoute que sur la machine (127.0.0.1)."""
from __future__ import annotations

import asyncio
import os
import secrets
import time
from pathlib import Path

TOOL = "/usr/local/bin/chablais-searxng"
SYSTEM = Path("/opt/chablais/searxng")                    # fourni avec l'image (ISO)
SETTINGS = Path(__file__).with_name("searxng.yml")
IDLE = 15 * 60


class LocalSearch:
    def __init__(self, data_dir: Path, dev: bool = False):
        # CHABLAIS_SEARXNG : adresse d'un SearXNG déjà lancé (développement)
        self.remote = os.environ.get("CHABLAIS_SEARXNG", "").rstrip("/")
        self.url = self.remote or "http://127.0.0.1:8888"
        # copie installée par le serveur quand l'image n'a pas la bonne version (mise à jour par Internet)
        self.own = Path(data_dir) / "searxng"
        self.dev = dev
        self.installing = False
        self.proc = None
        self.used = 0.0
        self._lock = asyncio.Lock()

    @property
    def available(self) -> bool:
        return bool(self.remote) or (self.home / ".version").exists()

    @property
    def home(self) -> Path:
        return self.own if (self.own / ".version").exists() else SYSTEM

    async def install(self) -> bool:
        """Installe ou met à jour le moteur si besoin (une cinquantaine de Mo à télécharger, une minute ou plus sur l'iMac)."""
        if self.dev or self.remote or self.installing or not os.access(TOOL, os.X_OK):
            return self.available
        self.installing = True
        try:
            p = await asyncio.create_subprocess_exec("nice", "-n", "10", TOOL, str(self.own),
                                                     stdout=asyncio.subprocess.DEVNULL)
            ok = await p.wait() == 0
        except OSError:
            ok = False
        finally:
            self.installing = False
        return ok

    async def keep_installed(self):
        """Au démarrage du serveur ; sans Internet, nouvel essai toutes les cinq minutes."""
        await asyncio.sleep(15)
        while not await self.install() and not self.dev:
            await asyncio.sleep(300)

    async def start(self):
        """Lance le moteur s'il ne tourne pas (sans attendre qu'il réponde)."""
        self.used = time.time()
        if self.remote:
            return
        if not self.available:                           # pas encore installé : tout de suite, on en a besoin
            if not self.installing:
                asyncio.create_task(self.install())
            return
        async with self._lock:
            if self.proc and self.proc.returncode is None:
                return
            home = self.home
            env = {**os.environ, "SEARXNG_SETTINGS_PATH": str(SETTINGS), "SEARXNG_SECRET": secrets.token_hex(16),
                   "PYTHONPATH": f"{home}:{home / 'lib'}"}
            self.proc = await asyncio.create_subprocess_exec(
                "nice", "-n", "7", "/usr/bin/python3", "-m", "searx.webapp", cwd=home, env=env,
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
            asyncio.create_task(self._stop_when_idle(self.proc))

    async def _stop_when_idle(self, proc):
        while proc.returncode is None:
            await asyncio.sleep(30)
            if time.time() - self.used > IDLE:
                await self.stop()

    async def stop(self):
        proc, self.proc = self.proc, None
        if proc and proc.returncode is None:
            proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), 4)
            except asyncio.TimeoutError:
                proc.kill()

    async def _ready(self, session, limit: float = 30):
        """Premier démarrage depuis le disque dur de l'iMac : plusieurs secondes."""
        end = time.time() + limit
        while time.time() < end:
            try:
                async with session.get(f"{self.url}/healthz", timeout=2) as r:
                    if r.status == 200:
                        return
            except Exception:                            # noqa: BLE001 — pas encore prêt
                pass
            if self.proc and self.proc.returncode is not None:
                break
            await asyncio.sleep(0.25)
        raise RuntimeError("SearXNG ne répond pas")

    async def search(self, session, q: str, lang: str = "fr") -> list[dict]:
        """Résultats bruts de SearXNG (title, url, content), déjà classés et sans doublons."""
        await self.start()
        await self._ready(session)
        async with session.get(f"{self.url}/search", params={"q": q, "format": "json", "language": {"zh": "zh-CN", "pt": "pt-PT"}.get(lang, lang)}, timeout=15) as r:
            r.raise_for_status()
            d = await r.json()
        if not d.get("results") and d.get("unresponsive_engines"):
            raise RuntimeError("aucun moteur n'a répondu")
        return d.get("results", [])
