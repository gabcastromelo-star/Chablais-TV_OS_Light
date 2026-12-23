"""Moteur de recherche local du Navigateur (SearXNG, installé par `chablais-searxng`).

Démarré quand le Navigateur s'ouvre et arrêté après un quart d'heure sans recherche : il occupe une
centaine de Mo, à laisser à la vidéo le reste du temps. Il n'écoute que sur la machine (127.0.0.1)."""
from __future__ import annotations

import asyncio
import os
import secrets
import time
from pathlib import Path

HOME = Path("/opt/chablais/searxng")
SETTINGS = Path("/etc/chablais/searxng.yml")
IDLE = 15 * 60


class LocalSearch:
    def __init__(self):
        # CHABLAIS_SEARXNG : adresse d'un SearXNG déjà lancé (développement)
        self.remote = os.environ.get("CHABLAIS_SEARXNG", "").rstrip("/")
        self.url = self.remote or "http://127.0.0.1:8888"
        self.proc = None
        self.used = 0.0
        self._lock = asyncio.Lock()

    @property
    def available(self) -> bool:
        return bool(self.remote) or (HOME / ".version").exists()

    async def start(self):
        """Lance le moteur s'il ne tourne pas (sans attendre qu'il réponde)."""
        self.used = time.time()
        if self.remote or not self.available:
            return
        async with self._lock:
            if self.proc and self.proc.returncode is None:
                return
            env = {**os.environ, "SEARXNG_SETTINGS_PATH": str(SETTINGS), "SEARXNG_SECRET": secrets.token_hex(16),
                   "PYTHONPATH": f"{HOME}:{HOME / 'lib'}"}
            self.proc = await asyncio.create_subprocess_exec(
                "nice", "-n", "7", "/usr/bin/python3", "-m", "searx.webapp", cwd=HOME, env=env,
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

    async def search(self, session, q: str) -> list[dict]:
        """Résultats bruts de SearXNG (title, url, content), déjà classés et sans doublons."""
        await self.start()
        await self._ready(session)
        async with session.get(f"{self.url}/search", params={"q": q, "format": "json", "language": "fr"}, timeout=15) as r:
            r.raise_for_status()
            return (await r.json()).get("results", [])
