"""Touches multimédia du clavier (Mac ou PC) et de la télécommande infrarouge Apple.

Sans gestionnaire de fenêtres, personne ne traite les touches volume quand Netflix
ou Disney+ ont le focus : le shell ne les reçoit pas. Le serveur les lit donc
directement sur les périphériques d'entrée du noyau (/dev/input/event*), quelle que
soit la fenêtre au premier plan. Aucune dépendance : lecture brute des événements.

L'utilisateur « chablais » fait partie du groupe input (lecture seule des événements).
"""
from __future__ import annotations

import asyncio
import os
import struct
from pathlib import Path

EV_KEY = 1
KEY_ESC, KEY_BACKSPACE, KEY_MENU, KEY_BACK = 1, 14, 139, 158
BTN_RIGHT = 273
KEY_MUTE, KEY_VOLUMEDOWN, KEY_VOLUMEUP = 113, 114, 115
POWER_KEYS = {116, 142}                  # bouton d'alimentation, touche de veille
KEY_NEXTSONG, KEY_PLAYPAUSE, KEY_PREVIOUSSONG = 163, 164, 165
# lecture/pause/pistes : déjà gérées par la fenêtre au premier plan (interface, Chrome).
# Seul le volume est global (sinon il serait appliqué deux fois).
WATCHED = {KEY_MUTE, KEY_VOLUMEDOWN, KEY_VOLUMEUP}
# « retour » : Échap, Menu de la télécommande Apple, clic droit. Le serveur
# ne s'en sert que pendant une recopie AirPlay (la fenêtre UxPlay recouvre l'interface).
BACK_KEYS = {KEY_ESC, KEY_MENU, KEY_BACK, BTN_RIGHT}   # pas ⌫ (Suppr) : il ne sert qu'à effacer
EVENT = struct.Struct("llHHi")          # struct input_event (timeval, type, code, value)


def _media_devices() -> dict[str, bool]:
    """Périphériques à lire (d'après /proc) → True si leurs touches volume comptent.
    Ceux qui ont des touches volume, une touche « retour » (Échap, Menu, clic droit) ou le bouton d'alimentation.
    La télécommande infrarouge Apple ne règle pas le volume : ses + / − servent à naviguer."""
    found = {}
    try:
        blocks = Path("/proc/bus/input/devices").read_text().split("\n\n")
    except OSError:
        return found
    for b in blocks:
        handlers = keys = None
        name = ""
        for line in b.splitlines():
            if line.startswith("N: Name="):
                name = line.split("=", 1)[1].lower()
            elif line.startswith("H: Handlers="):
                handlers = line.split("=", 1)[1].split()
            elif line.startswith("B: KEY="):
                keys = line.split("=", 1)[1].split()
        if not handlers or not keys:
            continue
        ir = "infrared" in name or "appleir" in name
        # bitmap en mots de 64 bits, le plus significatif en premier
        bits = 0
        for word in keys:
            bits = (bits << 64) | int(word, 16)
        volume = not ir and any(bits >> k & 1 for k in (KEY_VOLUMEUP, KEY_VOLUMEDOWN, KEY_MUTE))
        if volume or any(bits >> k & 1 for k in BACK_KEYS | POWER_KEYS):
            for hd in handlers:
                if hd.startswith("event"):
                    found[f"/dev/input/{hd}"] = volume
    return found


class MediaKeys:
    def __init__(self, on_key, dev: bool, on_new=None):
        self.on_key = on_key            # coroutine(nom) : volup, voldown, mute, back, power
        self.on_new = on_new            # coroutine() : un périphérique vient d'être branché
        self.enabled = os.name == "posix" and not dev
        self.open: dict[str, int] = {}
        self.volume: dict[str, bool] = {}
        self.task = None

    def start(self):
        if self.enabled:
            self.task = asyncio.create_task(self._scan_loop())

    async def stop(self):
        if self.task:
            self.task.cancel()
        loop = asyncio.get_running_loop()
        for fd in self.open.values():
            loop.remove_reader(fd)
            os.close(fd)
        self.open.clear()

    async def _scan_loop(self):
        # nouveaux claviers USB / Bluetooth : la liste des périphériques n'est relue
        # que lorsqu'un périphérique apparaît dans /dev/input (simple listdir sinon)
        seen = None
        while True:
            try:
                now = frozenset(os.listdir("/dev/input"))
            except OSError:
                now = frozenset()
            if now != seen:
                if self.on_new and seen is not None and now - seen:
                    asyncio.create_task(self.on_new())
                seen = now
                for path, volume in _media_devices().items():
                    self.volume[path] = volume
                    if path not in self.open:
                        self._attach(path)
            await asyncio.sleep(10)

    def _attach(self, path: str):
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
        except OSError:
            return
        self.open[path] = fd
        asyncio.get_running_loop().add_reader(fd, self._read, path, fd)

    def _detach(self, path: str, fd: int):
        asyncio.get_running_loop().remove_reader(fd)
        try:
            os.close(fd)
        except OSError:
            pass
        self.open.pop(path, None)

    def _read(self, path: str, fd: int):
        try:
            data = os.read(fd, EVENT.size * 64)
        except BlockingIOError:
            return
        except OSError:                  # clavier débranché
            self._detach(path, fd)
            return
        for i in range(0, len(data) - EVENT.size + 1, EVENT.size):
            _, _, typ, code, value = EVENT.unpack_from(data, i)
            if typ == EV_KEY and code in BACK_KEYS and value == 1:
                asyncio.create_task(self.on_key("back"))
                continue
            if typ == EV_KEY and code in POWER_KEYS and value == 1:
                asyncio.create_task(self.on_key("power"))
                continue
            # 1 = appui, 2 = répétition (touche maintenue) ; muet et lecture : appui seulement
            if typ != EV_KEY or code not in WATCHED or value not in (1, 2) or not self.volume.get(path):
                continue
            if value == 2 and code not in (KEY_VOLUMEUP, KEY_VOLUMEDOWN):
                continue
            name = {KEY_VOLUMEUP: "volup", KEY_VOLUMEDOWN: "voldown", KEY_MUTE: "mute",
                    KEY_PLAYPAUSE: "playpause", KEY_NEXTSONG: "next", KEY_PREVIOUSSONG: "prev"}[code]
            asyncio.create_task(self.on_key(name))
