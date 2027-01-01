"""Mise à jour du système depuis Paramètres › Système.

Le travail est fait par `chablais-update` (service systemd détaché, autorisé par sudoers) ;
le serveur, qui redémarre pendant l'opération, ne fait que relire son fichier d'état.
En mode dev, tout est simulé.
"""
from __future__ import annotations

import asyncio
import json
import time
from pathlib import Path

from . import __version__
from .system import run
from .langues import N_

TOOL = "/usr/local/bin/chablais-update"
STATE = Path("/run/chablais-update/status.json")
ASK_FULL = Path("/var/lib/chablais/maj-complete")     # lu par chablais-update --apply
DEV_STEPS = [N_("Recherche des mises à jour Debian"), N_("Installation des mises à jour Debian"),
             N_("Téléchargement de Chablais OS"), N_("Installation de Chablais OS"), N_("Vérification")]


class Updater:
    def __init__(self, dev: bool):
        self.dev = dev
        self._dev_start = 0.0

    async def check(self) -> dict:
        if self.dev:
            return {"ok": True, "current": __version__, "latest": "0.9.0", "available": True, "full": True, "error": None}
        code, out = await run(TOOL, "--check", timeout=40)
        try:
            return json.loads(out.strip().splitlines()[-1])
        except (ValueError, IndexError):
            return {"ok": False, "current": __version__, "latest": None, "available": False,
                    "error": N_("Vérification impossible")}

    async def status(self) -> dict:
        if self.dev:
            if not self._dev_start:
                return {"state": "idle"}
            n = int((time.time() - self._dev_start) / 2)
            if n >= len(DEV_STEPS):
                return {"state": "done", "pct": 100, "step": N_("Système à jour"), "version": "0.9.0", "packages": 12}
            return {"state": "running", "pct": 5 + n * 20, "step": DEV_STEPS[n]}
        try:
            st = json.loads(STATE.read_text("utf-8"))
        except (OSError, ValueError):
            return {"state": "idle"}
        # service disparu sans conclure (plantage) : c'est un échec
        if st.get("state") == "running" and await self._gone():
            st = json.loads(STATE.read_text("utf-8"))
            if st.get("state") == "running":
                st.update(state="error", step=N_("La mise à jour s'est interrompue"))
        return st

    async def _unit(self) -> str:
        _, out = await run("systemctl", "is-active", "chablais-update.service", timeout=5)
        return out.strip()

    async def _active(self) -> bool:
        return await self._unit() in ("active", "activating", "deactivating")

    async def _gone(self) -> bool:
        """Arrêt certain : systemd le dit deux fois. Son silence ne prouve rien, il se relance quand
        Debian met à jour libc6 ou systemd, et la mise à jour continue pendant ce temps."""
        for wait in (3, 0):
            if await self._unit() not in ("inactive", "failed"):
                return False
            await asyncio.sleep(wait)
        return True

    async def finish_reboot(self, reboot):
        """Au démarrage du serveur pendant une mise à jour lancée par un `chablais-update` d'avant la 0.5.2,
        qui ne relançait que l'interface : c'est le serveur qui redémarre l'ordinateur à la fin."""
        if self.dev:
            return
        st = await self.status()
        while st.get("state") == "running" and not st.get("reboot"):
            await asyncio.sleep(1)
            st = await self.status()
            if st.get("state") == "done":
                await asyncio.sleep(4)                   # le temps de lire le résultat sur la TV
                await reboot()

    async def start(self, full: bool = False) -> dict:
        """full : refaire la mise à jour complète même si cette version est déjà installée."""
        if self.dev:
            self._dev_start = time.time()
            return {"ok": True}
        if await self._active():
            return {"ok": True, "message": N_("Mise à jour déjà en cours")}
        if full:
            ASK_FULL.touch()
        else:
            ASK_FULL.unlink(missing_ok=True)
        since = time.time()
        code, out = await run("sudo", "-n", TOOL, "--apply", timeout=20)
        if code:
            return {"ok": False, "message": N_("La mise à jour n'a pas pu démarrer")}
        # le résultat d'une mise à jour précédente ne doit pas passer pour celui-ci
        for _ in range(40):
            try:
                if STATE.stat().st_mtime >= since - 1:
                    break
            except OSError:
                pass
            await asyncio.sleep(0.1)
        return {"ok": True}
