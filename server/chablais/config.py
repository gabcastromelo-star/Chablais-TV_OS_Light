"""Persistent JSON settings store for Chablais OS."""
from __future__ import annotations

import copy
import json
import os
import threading
from pathlib import Path

# réglages des anciennes versions, retirés au chargement (mpv n'est plus embarqué)
OBSOLETE = ("player_backend", "html5_hd")
# liste de chaînes proposée par défaut jusqu'à la première 1.0.0 : retirée une seule fois, on peut la remettre soi-même
OLD_IPTV = "https://iptv-org.github.io/iptv/countries/fr.m3u"

DEFAULTS: dict = {
    "device_name": "Chablais TV",
    "language": "fr",               # voir CODES (langues.py)
    "location": {"name": "Thonon-les-Bains", "lat": 46.3705, "lon": 6.4793, "country": "France"},
    "clock_24h": True,
    "world_clocks": ["Europe/Paris", "America/New_York", "Asia/Tokyo"],
    "effects": "auto",              # auto | balanced | eco (auto : eco sur machine modeste)
    "wallpaper": "aurore",          # aurore | prairie | agrume | lac | brume
    "video_quality": 720,           # lecteur intégré : définition YouTube (360 à 1440p)
    # auto : auto (selon la vidéo) | off | code de langue ; size : small | normal | large | xl ;
    # color : white | yellow ; back : none | soft | solid
    "subtitles": {"auto": "off", "size": "large", "color": "white", "back": "none"},
    # layout : voir KEYBOARDS (system.py) ; repeat : fast | normal | slow | off ; screen : auto | qwertz | azerty | qwerty
    "keyboard": {"layout": "ch-fr-mac", "repeat": "normal", "screen": "auto"},
    "screensaver_minutes": 10,
    "airplay": True,                # récepteur AirPlay (recopie d'écran iPhone/iPad/Mac)
    "browser_warm": True,
    "remote_lock": True,     # code demandé aux téléphones (télécommande, projection)
    "remote_pin": "",        # 4 chiffres, tiré au hasard au premier démarrage           # Chrome gardé prêt en arrière-plan : Netflix, Disney+… s'ouvrent et se ferment vite
    "suspend_button": True,         # « Mise en veille » dans le menu Alimentation (TV et téléphone)
    "sleep_minutes": 0,             # extinction automatique après N min sans activité (0 = jamais)
    "favorite_apps": ["youtube", "rts", "sunrise", "netflix", "disney", "spotify", "rtp", "news20", "tv", "radio", "music", "photos", "weather", "games", "settings"],
    "hidden_apps": [],        # applications masquées sur l'accueil
    "radio_favorites": [],
    "radio_country": "FR",
    "iptv_playlist": "",            # adresse d'une liste M3U, ajoutée par l'utilisateur : aucune n'est fournie
    "iptv_own": True,               # absent des anciens réglages : l'ancienne liste par défaut y est retirée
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
                saved = json.loads(path.read_text("utf-8"))
                if "iptv_own" not in saved and saved.get("iptv_playlist") == OLD_IPTV:
                    saved["iptv_playlist"] = ""
                _merge(self.data, saved)
            except (OSError, ValueError):
                pass
        for old in OBSOLETE:
            self.data.pop(old, None)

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
