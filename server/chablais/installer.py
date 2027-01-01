"""Installation sur disque pilotée depuis l'interface TV.

Le serveur liste les disques, lance `chablais-install` (via sudo, autorisé par
/etc/sudoers.d/chablais) et suit sa progression ligne par ligne ; l'assistant
du shell reçoit l'avancement en temps réel par WebSocket (message « install »).
En mode dev, tout est simulé.
"""
from __future__ import annotations

import asyncio
import json
import re
import shutil
import time
from pathlib import Path
from .langues import N_

# étapes de chablais-install et part de chaque étape dans la barre (en %)
STEPS = [N_("Vérification du disque"), N_("Partitionnement"), N_("Formatage"), N_("Copie du système"),
         N_("Configuration"), N_("Préparation du démarrage"), N_("Installation du chargeur EFI"), N_("Vérification de l'installation")]
STEPS_UPDATE = [N_("Vérification du disque"), N_("Recherche de Chablais OS"), N_("Protection de vos données"),
                N_("Mise à jour du système"), N_("Configuration"), N_("Préparation du démarrage"),
                N_("Installation du chargeur EFI"), N_("Vérification de la mise à jour")]
SPAN = [(0, 2), (2, 4), (4, 7), (7, 80), (80, 84), (84, 92), (92, 98), (98, 100)]
LOCALES = {"fr": "fr_CH.UTF-8", "pt": "pt_PT.UTF-8", "en": "en_US.UTF-8", "de": "de_CH.UTF-8", "it": "it_CH.UTF-8",
           "es": "es_ES.UTF-8", "nl": "nl_NL.UTF-8", "zh": "zh_CN.UTF-8"}
STATE_DIR = Path("/run/chablais-install")
LOG = STATE_DIR / "log"


def cmdline() -> str:
    try:
        return Path("/proc/cmdline").read_text()
    except OSError:
        return ""


class Installer:
    """L'installation tourne comme service systemd (chablais-install --detach) : elle
    survit à un redémarrage du serveur. Le serveur suit son journal et en déduit
    l'état ; au démarrage, il reprend le suivi d'une installation en cours."""

    def __init__(self, dev: bool, broadcast):
        self.dev = dev
        self.broadcast = broadcast      # coroutine(dict)
        self.status = self._blank("idle")
        self.task = None

    @staticmethod
    def _blank(state: str, disk: str | None = None) -> dict:
        return {"state": state, "pct": 0, "n": 0, "steps": STEPS, "step": "", "log": [], "disk": disk,
                "detail": "", "started": time.time(), "elapsed": 0, "eta": None,
                "last_activity": time.time(), "quiet": 0}

    # ------------------------------------------------------------ état
    @property
    def live(self) -> bool:
        return self.dev or "boot=live" in cmdline()

    @property
    def requested(self) -> bool:
        """Entrée « Installer » du menu de démarrage."""
        return "chablais.install=1" in cmdline() or self.auto

    @property
    def auto(self) -> bool:
        """Mise à jour complète sans clé : chablais-update a redémarré sur l'image posée sur le disque."""
        return not self.dev and "chablais.maj=1" in cmdline()

    async def run_auto(self, reboot):
        """Lance la mise à jour sans rien demander (ou reprend son suivi si le serveur a été relancé), puis redémarre."""
        if self.status["state"] == "idle" and not await self._start_auto():
            return
        await self.task
        if self.status["state"] == "done":
            await asyncio.sleep(8)      # le temps de lire le résultat
            await reboot()

    async def _start_auto(self) -> bool:
        self.status.update(state="running", steps=STEPS_UPDATE, update=True, auto=True, step=N_("Préparation"))
        proc = await asyncio.create_subprocess_exec("findmnt", "-no", "SOURCE", "/run/live/findiso",
                                                    stdout=asyncio.subprocess.PIPE)
        out, _ = await proc.communicate()
        proc = await asyncio.create_subprocess_exec("lsblk", "-no", "PKNAME", out.decode().strip() or "/dev/null",
                                                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        pk, _ = await proc.communicate()
        self.status["state"] = "idle"
        r = await self.start("/dev/" + pk.decode().strip(), {"update": True, "auto": True})
        if not r["ok"]:
            self.status.update(state="error", step=r["message"], auto=True)
            await self._push()
        return r["ok"]

    async def _push(self):
        st = self.status
        st["elapsed"] = int(time.time() - st["started"])
        st["quiet"] = int(time.time() - st["last_activity"])     # secondes sans nouvelle ligne
        # temps restant : extrapolé une fois la copie bien engagée
        st["eta"] = int(st["elapsed"] * (100 - st["pct"]) / st["pct"]) if st["state"] == "running" and st["pct"] >= 12 else None
        await self.broadcast({"type": "install", "status": st})

    def _apply(self, line: str) -> bool:
        """Met à jour l'état d'après une ligne du journal ; True si l'affichage change."""
        st = self.status
        st["last_activity"] = time.time()
        if line.startswith("@@INFO "):
            st["detail"] = line[7:]
            return True
        if line.startswith("@@STEP "):
            m = re.match(r"@@STEP (\d+)/\d+ (.*)", line)
            if m:
                st["n"] = int(m.group(1))
                st["step"] = m.group(2)
                st["pct"] = SPAN[st["n"] - 1][0]
                st["detail"] = ""
            return True
        if line.startswith("@@PCT "):
            lo, hi = SPAN[max(st["n"], 1) - 1]
            pct = lo + (hi - lo) * min(100, int(line[6:] or 0)) // 100
            changed = pct != st["pct"]
            st["pct"] = pct
            return changed
        if line.startswith("@@DONE"):
            st.update(state="done", pct=100, n=len(STEPS), step=N_("Installation terminée"))
            return True
        if line.startswith("@@ERROR "):
            st.update(state="error", step=f"Échec à l'étape « {line[8:]} »")
            return True
        st["log"] = (st["log"] + [line])[-14:]
        return True

    async def resume(self):
        """Au démarrage du serveur : reprendre le suivi d'une installation lancée avant."""
        if not self.dev and LOG.exists() and self.status["state"] == "idle":
            self.status = self._blank("running")
            self.status["started"] = LOG.stat().st_ctime
            if STEPS_UPDATE[1] in LOG.read_text(errors="replace")[:4000]:
                self.status.update(steps=STEPS_UPDATE, update=True, auto=self.auto)
            self.task = asyncio.create_task(self._follow())

    # ------------------------------------------------------------ disques
    async def disks(self) -> list[dict]:
        if self.dev:
            return [
                {"path": "/dev/sda", "size": 320_072_933_376, "model": "WDC WD3200AAJS (interne)", "tran": "sata", "removable": False, "parts": ["EFI (vfat)", "chablais (ext4)"], "chablais": True},
                {"path": "/dev/sdb", "size": 64_023_257_088, "model": "SanDisk Ultra (USB)", "tran": "usb", "removable": True, "parts": ["DONNEES (exfat)"]},
            ]
        proc = await asyncio.create_subprocess_exec(
            "lsblk", "-J", "-b", "-o", "NAME,PATH,SIZE,MODEL,TRAN,TYPE,RM,LABEL,FSTYPE,MOUNTPOINT",
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        out, _ = await proc.communicate()
        live_dev = await self._live_device()
        res = []
        for d in json.loads(out or b'{"blockdevices":[]}').get("blockdevices", []):
            if d.get("type") != "disk" or d.get("path") == live_dev or (d.get("size") or 0) < 8e9:
                continue
            parts = [f'{c.get("label") or c.get("name")} ({c.get("fstype") or "?"})' for c in d.get("children", []) or []]
            # un Chablais OS déjà installé : partition système ext4 nommée « chablais »
            has_os = any(c.get("label") == "chablais" and c.get("fstype") == "ext4" for c in d.get("children", []) or [])
            res.append({"path": d["path"], "size": d.get("size"), "model": (d.get("model") or N_("Disque")).strip(),
                        "tran": d.get("tran"), "removable": bool(d.get("rm")), "parts": parts, "chablais": has_os})
        res.sort(key=lambda x: (x["removable"], x["tran"] == "usb"))
        return res

    async def _live_device(self) -> str | None:
        proc = await asyncio.create_subprocess_exec("findmnt", "-no", "SOURCE", "/run/live/medium",
                                                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        out, _ = await proc.communicate()
        src = out.decode().strip()
        if not src:
            return None
        proc = await asyncio.create_subprocess_exec("lsblk", "-no", "PKNAME", src, stdout=asyncio.subprocess.PIPE)
        pk, _ = await proc.communicate()
        return "/dev/" + pk.decode().strip() if pk.strip() else src

    # ------------------------------------------------------------ installation
    async def start(self, disk: str, opts: dict) -> dict:
        if self.status["state"] == "running":
            return {"ok": False, "message": N_("Installation déjà en cours")}
        if not self.live:
            return {"ok": False, "message": N_("L'installation se lance depuis la clé USB Chablais OS")}
        disks = {d["path"]: d for d in await self.disks()}
        if not re.fullmatch(r"/dev/[a-z0-9]+", disk or "") or disk not in disks:
            return {"ok": False, "message": N_("Disque invalide")}
        update = bool(opts.get("update"))
        if update and not disks[disk].get("chablais"):
            return {"ok": False, "message": N_("Aucun Chablais OS sur ce disque : mise à jour impossible")}
        host = re.sub(r"[^a-z0-9-]", "", (opts.get("hostname") or "chablais").lower())[:40] or "chablais"
        language = opts.get("language")
        locale = LOCALES.get(language, "fr_CH.UTF-8")
        self.status = self._blank("running", disk)
        if update:
            self.status.update(steps=STEPS_UPDATE, update=True, auto=bool(opts.get("auto")))
        self.status["step"] = N_("Préparation")
        self.status["detail"] = N_("Lancement de l'installation")
        await self._push()
        if self.dev:
            self.task = asyncio.create_task(self._simulate())
        else:
            cmd = ["sudo", "-n", "/usr/local/bin/chablais-install", "--detach", "--yes", "--progress", disk,
                   "--locale", locale, "--hostname", host] + (["--refind"] if opts.get("refind") else []) \
                + (["--update"] if update else []) \
                + (["--language", language] if language in LOCALES else [])
            proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
            try:
                out, _ = await asyncio.wait_for(proc.communicate(), 45)
            except asyncio.TimeoutError:
                proc.kill()
                self.status = self._blank("idle")
                return {"ok": False, "message": N_("Le lancement de l'installation ne répond pas (45 s)")}
            if proc.returncode != 0:
                msg = out.decode(errors="replace").strip().splitlines()
                self.status = self._blank("idle")
                return {"ok": False, "message": (msg[-1] if msg else N_("Lancement impossible")).removeprefix("Erreur : ")}
            self.task = asyncio.create_task(self._follow())
        await self._push()
        return {"ok": True}

    async def _follow(self):
        """Suit le journal de l'installation jusqu'à @@DONE / @@ERROR."""
        pos, buf, idle, last_push = 0, b"", 0, 0.0
        while self.status["state"] == "running":
            await asyncio.sleep(0.5)
            try:
                with LOG.open("rb") as f:
                    f.seek(pos)
                    chunk = f.read()
            except OSError:
                chunk = b""
            pos += len(chunk)
            buf += chunk
            *lines, buf = re.split(rb"[\r\n]", buf)
            changed = False
            for raw in lines:
                line = raw.decode(errors="replace").strip()
                if line:
                    changed |= self._apply(line)
            if self.status["state"] != "running":
                break
            # service terminé sans @@DONE (coupure, plantage) : c'est un échec
            idle = 0 if chunk else idle + 1
            if idle >= 10 and idle % 10 == 0 and not await self._unit_active():
                self.status.update(state="error", step=f"L'installation s'est interrompue ({self.status['step'] or N_('démarrage')})")
                break
            # un battement par seconde : le temps écoulé avance à l'écran même sans nouvelle ligne
            if changed or time.time() - last_push >= 1:
                last_push = time.time()
                await self._push()
        await self._push()

    @staticmethod
    async def _unit_active() -> bool:
        proc = await asyncio.create_subprocess_exec("systemctl", "is-active", "--quiet", "chablais-install.service")
        return await proc.wait() == 0

    async def _simulate(self):
        await asyncio.sleep(0.5)
        for n, label in enumerate(self.status.get("steps") or STEPS, 1):
            self._apply(f"@@STEP {n}/{len(STEPS)} {label}")
            await self._push()
            if n == 4:
                for p in range(0, 101, 2):
                    await asyncio.sleep(0.2)
                    self._apply(f"@@PCT {p}")
                    self._apply(f"@@INFO {p * 3.7 / 100:.1f} Go sur 3.7 Go · 48 Mo/s")
                    await self._push()
            else:
                await asyncio.sleep(1)
        self._apply("@@DONE 42")
        await self._push()

    @staticmethod
    def has_tools() -> bool:
        return bool(shutil.which("lsblk"))
