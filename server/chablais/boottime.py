"""Durées du dernier démarrage et du dernier rallumage, affichées dans Infos système.

Le chargeur GRUB note l'heure de l'horloge interne dans son fichier d'environnement (voir
/etc/grub.d/41_chablais_veille) ; on la compare à celle où l'accueil s'affiche. Ce qui précède GRUB
(le démarrage propre au Mac) ne peut pas être mesuré d'ici.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

RTC = Path("/sys/class/rtc/rtc0/time")
GRUBENV = Path("/boot/grub/grubenv")
BOOT_ID = Path("/proc/sys/kernel/random/boot_id")
DAY = 86400


def seconds(text: str) -> int | None:
    m = re.fullmatch(r"(\d{1,2}):(\d{1,2}):(\d{1,2})", text.strip())
    return int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3]) if m else None


def since_grub(env: str, now: str) -> int | None:
    """Secondes entre l'heure notée par GRUB et `now` (même horloge) ; None si illisible."""
    m = re.search(r"^chablais_heure=(.*)$", env, re.M)
    start, end = seconds(m[1]) if m else None, seconds(now)
    if start is None or end is None:
        return None
    d = (end - start) % DAY
    return d if d < 1800 else None


class BootTimes:
    def __init__(self, data_dir: Path, dev: bool):
        self.file = data_dir / "demarrage.json"
        self.woken = data_dir / "rallumage.json"     # écrit par chablais-veille
        # une seule mesure par démarrage : relancer le serveur ou l'interface n'y change rien
        self.boot = None if dev or not RTC.exists() else BOOT_ID.read_text().strip()
        self.pending = bool(self.boot) and (self.read()["boot"] or {}).get("id") != self.boot

    def shown(self):
        """L'accueil vient de s'afficher pour la première fois depuis le démarrage."""
        self.pending = False
        try:
            total = since_grub(GRUBENV.read_text(errors="replace"), RTC.read_text())
            up = float(Path("/proc/uptime").read_text().split()[0])
            self.file.write_text(json.dumps({"id": self.boot, "total": total, "system": round(up), "date": int(time.time())}))
        except (OSError, ValueError):
            pass

    def read(self) -> dict:
        out = {}
        for key, f in (("boot", self.file), ("wake", self.woken)):
            try:
                out[key] = json.loads(f.read_text())
            except (OSError, ValueError):
                out[key] = None
        return out
