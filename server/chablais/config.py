"""Persistent JSON settings store for Chablais OS."""
from __future__ import annotations

import copy
import json
import os
import threading
from pathlib import Path

DEFAULTS: dict = {
    "device_name": "Chablais TV",
    "location": {"name": "Thonon-les-Bains", "lat": 46.3705, "lon": 6.4793, "country": "France"},
    "clock_24h": True,
    "world_clocks": ["Europe/Paris", "America/New_York", "Asia/Tokyo"],
    "effects": "auto",              # auto | full | balanced | eco (auto : eco sur machine modeste)
    "wallpaper": "aurore",          # aurore | prairie | agrume | lac | brume
    "player_backend": "auto",       # auto | html5 | mpv
    "video_quality": 720,
    "html5_hd": True,               # lecteur intégré : YouTube 720p (image et son séparés, resynchronisés)
    "screensaver_minutes": 10,
    "airplay": True,                # récepteur AirPlay (recopie d'écran iPhone/iPad/Mac)
    "browser_warm": True,
    "remote_lock": True,     # code demandé aux téléphones (télécommande, projection)
    "remote_pin": "",        # 4 chiffres, tiré au hasard au premier démarrage           # Chrome gardé prêt en arrière-plan : Netflix, Disney+… s'ouvrent et se ferment vite
    "sleep_minutes": 0,             # veille prolongée automatique après N min sans activité (0 = jamais)
    "favorite_apps": ["youtube", "rts", "sunrise", "netflix", "disney", "spotify", "rtp", "tv", "radio", "music", "photos", "weather", "games", "settings"],
    "radio_favorites": [],
    "radio_country": "FR",
    "iptv_playlist": "https://iptv-org.github.io/iptv/countries/fr.m3u",
    "iptv_favorites": [],
    "podcast_subscriptions": [],
    "bookmarks": [
        {"title": "Wikipédia", "url": "https://fr.wikipedia.org"},
        {"title": "Le Messager", "url": "https://www.lemessager.fr"},
        {"title": "MétéoSuisse", "url": "https://www.meteosuisse.admin.ch"},
        {"title": "Arte", "url": "https://www.arte.tv/fr/"},
    ],
    "remote": {
        "layout": "dpad",            # dpad | touchpad
        "accent": "#2fb36b",
        "secondary": "#ff8a3d",
        "theme": "light",            # light | dark
        "haptics": True,
        "buttons": {"volume": True, "media": True, "power": True, "keyboard": True,
                    "apps": True, "home": True, "numbers": False},
        "shortcuts": ["youtube", "tv", "radio", "music", "photos", "weather"],
        "order": ["nav", "media", "volume", "apps", "keyboard"],
    },
}


def _merge(base: dict, patch: dict) -> dict:
    for key, value in patch.items():
        if isinstance(value, dict) and isinstance(base.get(key), dict):
            _merge(base[key], value)
        else:
            base[key] = value
    return base


class JsonStore:
    def __init__(self, path: Path, defaults: dict | None = None):
        self.path = path
        self._lock = threading.Lock()
        self.data = copy.deepcopy(defaults or {})
        if path.exists():
            try:
                _merge(self.data, json.loads(path.read_text("utf-8")))
            except (OSError, ValueError):
                pass

    def get(self, key, default=None):
        return self.data.get(key, default)

    def update(self, patch: dict) -> dict:
        with self._lock:
            _merge(self.data, patch)
            self._save()
        return self.data

    def set(self, key, value):
        with self._lock:
            self.data[key] = value
            self._save()

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data, ensure_ascii=False, indent=2), "utf-8")
        os.replace(tmp, self.path)
