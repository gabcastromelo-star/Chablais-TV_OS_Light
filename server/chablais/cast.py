"""Projection depuis un téléphone.

* AirPlay (iPhone, iPad, Mac) : récepteur UxPlay lancé en tâche de fond ; la TV apparaît
  dans « Recopie de l'écran ». Sa fenêtre est mise en plein écran dès qu'un appareil se connecte.
* Tous les téléphones (Android compris) : la télécommande web envoie des photos, des vidéos
  ou un lien ; les fichiers sont rangés dans Images/Téléphone et Vidéos/Téléphone.
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
import shutil
import time
from pathlib import Path

log = logging.getLogger("chablais.cast")
# journal d'UxPlay quand un appareil inconnu demande à se connecter (code tiré au hasard)
PIN_LINE = re.compile(r'ENTER PIN = "(\d{4})"')

IMAGE = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"}
VIDEO = {".mp4", ".mov", ".m4v", ".webm", ".mkv", ".3gp"}
MAX_FILE = 2 * 1024 ** 3          # 2 Go par fichier


def safe_name(name: str) -> str:
    stem, ext = os.path.splitext(os.path.basename(name or "fichier"))
    stem = re.sub(r"[^\w\-. ]+", "_", stem).strip(" ._")[:80] or "fichier"
    return stem + ext.lower()[:8]


class Uploads:
    def __init__(self, home: Path):
        self.photos = home / "Images" / "Téléphone"
        self.videos = home / "Vidéos" / "Téléphone"

    async def save(self, part) -> dict | None:
        """Enregistre une partie multipart (fichier) ; renvoie {path, kind, name} ou None."""
        name = safe_name(part.filename or "")
        ext = os.path.splitext(name)[1]
        kind = "photo" if ext in IMAGE else "video" if ext in VIDEO else None
        if not kind:
            return None
        folder = self.photos if kind == "photo" else self.videos
        folder.mkdir(parents=True, exist_ok=True)
        dest = folder / f"{time.strftime('%Y%m%d-%H%M%S')}-{name}"
        size = 0
        with open(dest, "wb") as f:
            while chunk := await part.read_chunk(256 * 1024):
                size += len(chunk)
                if size > MAX_FILE:
                    f.close()
                    dest.unlink(missing_ok=True)
                    return None
                f.write(chunk)
        return {"path": str(dest), "kind": kind, "name": os.path.splitext(name)[0], "folder": "Téléphone", "mtime": time.time()}


class AirPlay:
    """Récepteur UxPlay (paquet uxplay) : toujours à l'écoute, coûte ~0 % de CPU au repos."""

    def __init__(self, on_change, dev: bool, on_pin=None):
        self.on_change = on_change        # coroutine(dict) appelée quand une projection commence/finit
        # coroutine(code | None) : code à afficher sur la TV pour un nouvel appareil (None = le masquer)
        self.on_pin = on_pin
        self._pin_shown = None            # tâche qui masque le code s'il n'est jamais saisi
        self.dev = dev
        self.proc = None
        self.task = None
        self.name = "Chablais TV"
        self.active = False
        self._quick = False
        self.available = bool(shutil.which("uxplay")) and not dev and bool(os.environ.get("DISPLAY"))
        # code demandé comme sur une Apple TV : 4 chiffres tirés au hasard pour chaque nouvel appareil,
        # affichés sur la TV, saisis une seule fois ; l'appareil est ensuite mémorisé (UxPlay ≥ 1.67)
        self.pin = False
        self.reg = None                   # appareils autorisés (fichier privé, jamais affiché)
        self.supports_pin = False
        self.rect = None                  # (x, y, l, h) : cadre dans l'app Téléphone ; None = plein écran
        if self.available:
            import subprocess
            try:
                h = subprocess.run(["uxplay", "-h"], capture_output=True, text=True, timeout=5)
                self.supports_pin = "-pin" in (h.stdout + h.stderr)
            except (OSError, subprocess.SubprocessError):
                pass

    def status(self) -> dict:
        return {"available": self.available, "running": bool(self.proc and self.proc.returncode is None),
                "active": self.active, "name": self.name, "full": self.rect is None,
                "pin": bool(self.pin and self.supports_pin), "pin_supported": self.supports_pin}

    async def start(self, name: str, pin: bool = False):
        self.name = (name or "Chablais TV").strip()[:40] or "Chablais TV"
        self.pin = bool(pin)
        if not self.available or (self.proc and self.proc.returncode is None):
            return
        self.task = asyncio.create_task(self._run())

    async def disconnect(self) -> bool:
        """Coupe la recopie en cours depuis la TV : UxPlay est relancé (la fenêtre se ferme,
        le téléphone affiche la fin de la recopie) et reste à l'écoute pour la suivante."""
        if not self.active or not (self.proc and self.proc.returncode is None):
            return False
        self._quick = True
        self.proc.terminate()
        await self._set(False)
        return True

    async def place(self, rect: tuple[int, int, int, int] | None):
        """Recopie dans le cadre de l'app Téléphone (rect) ou en plein écran (None)."""
        if not self.active:               # position arrivée après la fin de la recopie
            return
        self.rect = rect
        await self._windows(True)

    async def restart(self, name: str, pin: bool = False):
        await self.stop()
        await self.start(name, pin)

    async def stop(self):
        if self.task:
            self.task.cancel()
            self.task = None
        if self.proc and self.proc.returncode is None:
            self.proc.terminate()
            try:
                await asyncio.wait_for(self.proc.wait(), 3)
            except asyncio.TimeoutError:
                self.proc.kill()
        self.proc = None
        await self._set(False)

    async def _set(self, active: bool):
        if active != self.active:
            self.active = active
            if not active:
                self.rect = None
            await self.on_change(self.status())

    async def _run(self):
        # -nh : pas de « @machine » dans le nom · -avdec : décodage H.264 logiciel
        # (la Radeon HD 2600 n'a pas de décodage matériel utilisable) · -nohold : un nouvel appareil
        # peut prendre la main · ximagesink : sortie X11 simple, sans OpenGL. Pas de -fs : la
        # fenêtre est placée par le serveur (cadre de l'app Téléphone ou plein écran).
        args = ["uxplay", "-n", self.name, "-nh", "-avdec", "-fps", "30", "-nohold",
                "-vs", "ximagesink", "-as", "pulsesink"]
        if self.pin and self.supports_pin:
            # -pin sans valeur : un nouveau code au hasard pour chaque appareil inconnu ;
            # -reg : appareils déjà autorisés, qui n'ont plus de code à saisir
            args += ["-pin"]
            if self.reg:
                args += ["-reg", str(self.reg)]
        # UxPlay écrit son journal avec printf : vers un tube, il reste dans un tampon de 4 Ko et
        # « Begin streaming » n'arrivait jamais à temps. stdbuf -oL : une ligne = un envoi.
        if shutil.which("stdbuf"):
            args = ["stdbuf", "-oL"] + args
        self._private_reg()
        backoff = 2
        while True:
            try:
                self.proc = await asyncio.create_subprocess_exec(
                    *args, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
            except OSError as exc:
                log.warning("uxplay: %s", exc)
                self.available = False
                return
            t0 = time.time()
            watch = asyncio.create_task(self._watch())
            async for raw in self.proc.stdout:
                line = raw.decode(errors="replace").strip()
                low = line.lower()
                m = PIN_LINE.search(line)
                if m:
                    await self._show_pin(m.group(1))
                elif "registered new client" in low:
                    await self._show_pin(None)        # code accepté : appareil mémorisé
                    self._private_reg()
                elif "begin streaming" in low or "mirroring initialized" in low:
                    await self._show_pin(None)
                    await self._begin()
                elif "lost connection" in low:
                    # (« Connection closed » ne suffit pas : l'iPhone ouvre et ferme d'autres
                    # connexions pendant une recopie. La fin est vue à la fermeture de la fenêtre.)
                    await self._set(False)
            watch.cancel()
            await self.proc.wait()
            await self._set(False)
            # relance automatique (plantage GStreamer, changement de réseau…)
            backoff = 2 if time.time() - t0 > 60 or self._quick else min(backoff * 2, 60)
            if self._quick:                  # coupure demandée : de nouveau à l'écoute tout de suite
                self._quick = False
                backoff = 1
            await asyncio.sleep(backoff)

    def _private_reg(self):
        """Liste des appareils autorisés : lisible par le système seul, jamais affichée."""
        if not self.reg:
            return
        try:
            # créé ici, vide et privé : UxPlay ne fait qu'y ajouter des lignes (mode « a »),
            # le fichier garde donc ces droits
            os.close(os.open(self.reg, os.O_CREAT | os.O_WRONLY, 0o600))
            os.chmod(self.reg, 0o600)
        except OSError:
            pass

    async def _show_pin(self, code: str | None):
        """Affiche (ou masque) sur la TV le code à saisir sur l'appareil, comme une Apple TV."""
        if self._pin_shown:
            self._pin_shown.cancel()
            self._pin_shown = None
        if self.on_pin:
            await self.on_pin(code)
        if code:                          # jamais saisi (annulé sur l'iPhone) : on le retire après 2 min
            async def expire():
                await asyncio.sleep(120)
                self._pin_shown = None
                if self.on_pin:
                    await self.on_pin(None)
            self._pin_shown = asyncio.create_task(expire())

    async def _begin(self):
        if not self.active:
            await self._set(True)
            asyncio.create_task(self._fit())

    async def _watch(self):
        """Filet de sécurité si le journal ne dit rien : une fenêtre UxPlay visible = recopie."""
        while True:
            await asyncio.sleep(3)
            if not self.active and await self._windows(False) > 0:
                await self._begin()

    async def _windows(self, fit: bool) -> int:
        """Nombre de fenêtres UxPlay ; avec fit, les place au premier plan, dans le cadre de
        l'app Téléphone ou sur tout l'écran (pas de gestionnaire de fenêtres pour le faire)."""
        pattern = "UxPlay|" + re.sub(r"[^\w ]", "", self.name)
        script = ('n=0; if [ -n "$R" ]; then set -- $R; else g=$(xdotool getdisplaygeometry) || exit 0; set -- 0 0 $g; fi; '
                  'for w in $(xdotool search --onlyvisible --name "$P"); do n=$((n+1)); '
                  + ('xdotool windowmove "$w" "$1" "$2" windowsize "$w" "$3" "$4" windowraise "$w"; ' if fit else '')
                  + 'done; echo $n')
        try:
            r = " ".join(str(v) for v in self.rect) if self.rect else ""
            p = await asyncio.create_subprocess_exec("sh", "-c", script, env={**os.environ, "P": pattern, "R": r},
                                                     stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
            out, _ = await p.communicate()
            return int(out.decode().strip() or 0)
        except (OSError, ValueError):
            return 0

    async def _fit(self):
        for delay in (0.8, 1.5, 3.0):
            await asyncio.sleep(delay)
            await self._windows(True)
        # fin de projection : la fenêtre UxPlay se ferme quand le téléphone arrête la recopie
        missing = 0
        while self.active:
            await asyncio.sleep(2)
            missing = missing + 1 if await self._windows(False) == 0 else 0
            if missing >= 2:
                await self._set(False)
