"""YouTube backend built on yt-dlp: search, shelves, channels, streams.

Everything blocking runs in a thread pool.  Results are cached briefly so the
TV interface feels instant when navigating back and forth.
"""
from __future__ import annotations

import asyncio
import functools
import importlib.util
import json
import re
import threading
import time
import urllib.parse
import urllib.request

# yt-dlp représente près de la moitié du chargement du serveur : importé au premier besoin (_lib),
# pour que l'accueil n'attende pas
HAS_YT_DLP = importlib.util.find_spec("yt_dlp") is not None

# YouTube removed its public "Trending" page in 2025: shelves are curated searches
# restricted to videos uploaded this week (sp=EgQIAxAB = this week + type video).
SHELVES = [
    {"id": "music", "title": "Musique", "q": "clip officiel"},
    {"id": "news", "title": "Actualités", "q": "actualité journal"},
    {"id": "gaming", "title": "Jeux vidéo", "q": "gaming"},
    {"id": "sport", "title": "Sport", "q": "résumé match"},
    {"id": "science", "title": "Sciences & Tech", "q": "science vulgarisation"},
    {"id": "food", "title": "Cuisine", "q": "recette facile"},
    {"id": "nature", "title": "Nature & Voyages", "q": "4K nature documentaire"},
]
WEEK_FILTER = "EgQIAxAB"

# Shorts : pages publiques des mots-clés YouTube (pas de compte, donc pas de fil personnalisé)
SHORTS = [
    {"id": "shorts", "title": "Du moment"},
    {"id": "humour", "title": "Humour"},
    {"id": "football", "title": "Football"},
    {"id": "cuisine", "title": "Cuisine"},
    {"id": "animaux", "title": "Animaux"},
    {"id": "science", "title": "Sciences"},
    {"id": "voyage", "title": "Voyages"},
    {"id": "musique", "title": "Musique"},
]


class _Cache:
    def __init__(self):
        self._d: dict = {}

    def get(self, key, ttl):
        hit = self._d.get(key)
        if hit and time.time() - hit[0] < ttl:
            return hit[1]
        return None

    def put(self, key, value):
        self._d[key] = (time.time(), value)
        if len(self._d) > 300:
            for k in sorted(self._d, key=lambda k: self._d[k][0])[:100]:
                self._d.pop(k, None)
        return value


def _thumb(video_id: str, quality: str = "mqdefault") -> str:
    return f"https://i.ytimg.com/vi/{video_id}/{quality}.jpg"


def _fr_count(text: str | None) -> int | None:
    """« 67 251 329 vues », « 1,2 M de vues », « 15 k spectateurs » → nombre."""
    m = re.match(r"(\d[\d\s]*(?:,\d+)?)\s*(k|M|Md)?(?![A-Za-zé])", (text or "").strip())
    if not m:
        return None
    n = float(re.sub(r"\s", "", m[1]).replace(",", "."))
    return round(n * {None: 1, "k": 1e3, "M": 1e6, "Md": 1e9}[m[2]])


def _patch_counts():
    """Listes demandées en français : yt-dlp ne sait lire que les nombres écrits à l'anglaise
    (67 251 329 devenait 67)."""
    from yt_dlp.extractor.youtube._base import YoutubeBaseInfoExtractor as base
    original = base._get_count

    def get_count(self, data, *paths):
        if self._preferred_lang == "fr" and (n := _fr_count(self._get_text(data, *paths))) is not None:
            return n
        return original(self, data, *paths)
    base._get_count = get_count


@functools.lru_cache(maxsize=1)
def _load():
    import yt_dlp  # type: ignore
    try:
        _patch_counts()
    except Exception:           # yt-dlp se met à jour seul : son intérieur peut changer
        pass
    return yt_dlp


_load_lock = threading.Lock()


def _lib():
    """yt-dlp, chargé une seule fois même si plusieurs demandes arrivent ensemble."""
    with _load_lock:
        return _load()


def _innertube(endpoint: str, **body) -> dict:
    """Demande directe à YouTube, en français."""
    body["context"] = {"client": {"clientName": "WEB", "clientVersion": "2.20261201.00.00", "hl": "fr", "gl": "CH"}}
    req = urllib.request.Request(f"https://www.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false",
                                 json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=6) as r:
        return json.load(r)


# onglets d'une chaîne repris sur la TV (pas les posts ni la boutique : rien à y regarder)
TABS = ("videos", "shorts", "streams", "releases", "podcasts", "playlists")


def _channel_tabs(channel_id: str) -> tuple[list[str], int | None]:
    """Onglets que cette chaîne possède vraiment, dans l'ordre de TABS, et nombre d'abonnés."""
    subs = None
    try:
        page = _innertube("browse", browseId=channel_id)
        m = re.search(r'"(\d[^"]{0,20}?)\s(?:d’|d\')?abonnés"', json.dumps(page.get("header"), ensure_ascii=False))
        subs = _fr_count(m[1]) if m else None
        tabs = page["contents"]["twoColumnBrowseResultsRenderer"]["tabs"]
        found = {t["tabRenderer"]["endpoint"]["commandMetadata"]["webCommandMetadata"]["url"].rsplit("/", 1)[-1]
                 for t in tabs if "tabRenderer" in t}
        return [t for t in TABS if t in found or t == "videos"], subs
    except Exception:
        return ["videos", "shorts", "playlists"], subs


def _release_covers(channel_id: str) -> dict[str, str]:
    """Pochettes de l'onglet Sorties, que yt-dlp ne donne pas : identifiant de la liste → image."""
    covers = {}

    def walk(x):
        if isinstance(x, list):
            for v in x:
                walk(v)
        elif isinstance(x, dict):
            if (p := x.get("playlistRenderer")) and p.get("playlistId"):
                covers[p["playlistId"]] = _best_thumb((p.get("thumbnails") or [{}])[0].get("thumbnails"))
            else:
                walk(list(x.values()))
    try:
        # « params » : l'onglet Sorties, le même pour toutes les chaînes
        walk(_innertube("browse", browseId=channel_id, params="EghyZWxlYXNlc_IGBQoDsgEA").get("contents"))
    except Exception:           # sans pochettes, les titres suffisent
        pass
    return covers


def _french_title(video_id: str) -> str | None:
    """Titre traduit par la chaîne, sinon l'original : yt-dlp ne donne que l'original pour une vidéo seule."""
    try:
        data = _innertube("next", videoId=video_id)
        parts = data["contents"]["twoColumnWatchNextResults"]["results"]["results"]["contents"]
        runs = next(p["videoPrimaryInfoRenderer"] for p in parts if "videoPrimaryInfoRenderer" in p)["title"]["runs"]
        return "".join(x["text"] for x in runs) or None
    except Exception:
        return None


def _best_thumb(thumbs, fallback=""):
    if not thumbs:
        return fallback
    thumbs = [t for t in thumbs if t.get("url")]
    if not thumbs:
        return fallback
    thumbs.sort(key=lambda t: (t.get("width") or 0) * (t.get("height") or 0))
    pick = next((t for t in thumbs if (t.get("width") or 0) >= 300), thumbs[-1])
    url = pick["url"]
    return "https:" + url if url.startswith("//") else url


SUB_LANGS = {"fr": "Français", "en": "English", "pt": "Português", "de": "Deutsch", "it": "Italiano", "es": "Español"}


def _subtitles(info: dict) -> list[dict]:
    """Sous-titres WebVTT : ceux de l'auteur, puis l'automatique dans la langue parlée,
    puis ses traductions par YouTube (souvent refusées : erreur 429)."""
    out, seen = [], set()

    def add(code, tracks, auto, translated=False):
        base = code.split("-")[0]
        vtt = next((t for t in tracks if t.get("ext") == "vtt" and t.get("url")), None)
        if not vtt or base in seen or ("tlang=" in vtt["url"]) != translated:
            return
        # la langue parlée est toujours proposée ; pour le reste, les langues de SUB_LANGS
        if base not in SUB_LANGS and (translated or "kind=asr" not in vtt["url"]):
            return
        seen.add(base)
        # langue hors liste : le shell la nomme en français d'après son code
        out.append({"lang": base, "label": SUB_LANGS.get(base, "") + (" (traduction auto)" if translated else " (auto)" if auto else ""),
                    "url": vtt["url"], "auto": auto, "translated": translated})

    for code, tracks in (info.get("subtitles") or {}).items():
        add(code, tracks, False)
    autos = info.get("automatic_captions") or {}
    for translated in (False, True):
        for code, tracks in autos.items():
            add(code, tracks, True, translated)
    order = list(SUB_LANGS)
    return sorted(out, key=lambda t: (t["auto"], t["translated"], order.index(t["lang"]) if t["lang"] in order else 99))


_VTT_TIME = re.compile(r"((?:\d+:)?\d+:\d+\.\d+)\s+-->\s+((?:\d+:)?\d+:\d+\.\d+)")


def _vtt_seconds(t: str) -> float:
    total = 0.0
    for part in t.split(":"):
        total = total * 60 + float(part)
    return total


def clean_vtt(text: str) -> str:
    """Sous-titres lisibles : texte centré en bas, sans doublon. Les fichiers YouTube portent des
    positions, des couleurs et des lignes répétées (effets de contour) prévues pour son seul lecteur."""
    out, seen, shift = ["WEBVTT"], set(), None
    # séparateur : ligne vraiment vide (les automatiques contiennent des lignes d'une seule espace)
    for block in re.split(r"\n{2,}", text.replace("\r\n", "\n")):
        lines = block.split("\n")
        i = next((n for n, line in enumerate(lines) if _VTT_TIME.match(line.strip())), None)
        if i is None:
            continue
        start, end = _VTT_TIME.match(lines[i].strip()).groups()
        body = [re.sub(r"</?(?!i>)[^>]*>|[\u200b-\u200f\u2060\ufeff]", "", line) for line in lines[i + 1:]]
        body = [s for s in (" ".join(line.split()) for line in body) if s]
        key = (start, end, tuple(body))
        # automatiques : une image de transition de 10 ms entre deux lignes, inutile et clignotante
        if not body or key in seen or _vtt_seconds(end) - _vtt_seconds(start) < 0.05:
            continue
        seen.add(key)
        # RTP : certains fichiers commencent à 01:00:00 (heure de la bande de diffusion) au lieu de 0
        if shift is None:
            shift = _vtt_seconds(start) >= 3600
        if shift:
            start, end = (re.sub(r"^\d+", lambda m: f"{max(0, int(m[0]) - 1):02d}", t) for t in (start, end))
        out.append(f"{start} --> {end}\n" + "\n".join(body))
    return "\n\n".join(out) + "\n"


def _audio_tracks(auds: list[dict]) -> list[dict]:
    """Une piste par langue pour les vidéos doublées, l'originale en tête (`auds` : la meilleure en dernier)."""
    best = {f.get("language") or "": f for f in auds}
    tracks = [{"lang": lang, "url": f["url"], "original": (f.get("language_preference") or -1) > 0}
              for lang, f in best.items()]
    return sorted(tracks, key=lambda t: not t["original"]) if len(tracks) > 1 else []


def _size(f: dict) -> int:
    """Définition d'un format : 720 pour 1280×720 comme pour un Short en 720×1280."""
    return min(f.get("height") or 0, f.get("width") or 10 ** 6)


def _short_entry(e: dict) -> dict | None:
    v = _video_entry(e)
    # l'image du Short est en hauteur ; celle des vidéos ajoute des bandes sur les côtés
    return v and {**v, "short": True, "thumb": _best_thumb(e.get("thumbnails"), v["thumb_hq"])}


def _video_entry(e: dict) -> dict | None:
    vid = e.get("id")
    if not vid or e.get("ie_key") not in (None, "Youtube") and len(vid) != 11:
        return None
    if len(vid) != 11:
        return None
    return {
        "id": vid,
        "title": e.get("title") or "",
        "channel": e.get("channel") or e.get("uploader") or "",
        "channel_id": e.get("channel_id") or e.get("uploader_id") or "",
        "duration": e.get("duration"),
        "views": e.get("view_count"),
        "live": e.get("live_status") == "is_live",
        "thumb": _thumb(vid),
        "thumb_hq": _thumb(vid, "hqdefault"),
    }


class YouTube:
    def __init__(self):
        self.cache = _Cache()
        self.available = HAS_YT_DLP
        self.http_headers = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                             "(KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36"}

    def _ydl(self, **opts):
        base = {"quiet": True, "no_warnings": True, "skip_download": True,
                "socket_timeout": 15,
                # moteur JavaScript pour les signatures YouTube : deno (ISO) ou node (poste de dev)
                "js_runtimes": {"deno": {}, "node": {}},
                # titres des listes en français quand la chaîne les a traduits
                "extractor_args": {"youtube": {"lang": ["fr"]}, "youtubetab": {"lang": ["fr"]}}}
        base.update(opts)
        return _lib().YoutubeDL(base)

    async def preload(self):
        """Chargé en arrière-plan une fois l'accueil affiché : la première vidéo n'attend pas."""
        if self.available:
            await asyncio.get_running_loop().run_in_executor(None, _lib)

    async def _extract(self, url: str, **opts) -> dict:
        def work():
            with self._ydl(**opts) as ydl:
                return ydl.extract_info(url, download=False)
        return await asyncio.get_running_loop().run_in_executor(None, work)

    async def _flat(self, url: str, limit: int) -> list[dict]:
        info = await self._extract(url, extract_flat="in_playlist", playlistend=limit)
        out = []
        for e in info.get("entries") or []:
            v = _video_entry(e)
            if v:
                out.append(v)
        return out

    # ------------------------------------------------------------------ public
    async def search(self, q: str, limit: int = 24) -> list[dict]:
        key = ("s", q, limit)
        if (hit := self.cache.get(key, 600)) is not None:
            return hit
        res = await self._flat(f"ytsearch{limit}:{q}", limit)
        return self.cache.put(key, res)

    async def shelf(self, shelf_id: str, limit: int = 16) -> dict:
        shelf = next((s for s in SHELVES if s["id"] == shelf_id), None)
        if not shelf:
            return {"id": shelf_id, "title": "", "items": []}
        key = ("shelf", shelf_id, limit)
        if (hit := self.cache.get(key, 1800)) is not None:
            return hit
        url = ("https://www.youtube.com/results?search_query="
               + urllib.parse.quote(shelf["q"]) + "&sp=" + WEEK_FILTER)
        items = await self._flat(url, limit)
        return self.cache.put(key, {**shelf, "items": items})

    def shelves(self) -> list[dict]:
        return [{"id": s["id"], "title": s["title"]} for s in SHELVES]

    async def channel(self, channel: str, limit: int = 30) -> dict:
        key = ("ch", channel, limit)
        if (hit := self.cache.get(key, 1800)) is not None:
            return hit
        if channel.startswith("@"):
            base = f"https://www.youtube.com/{channel}"
        elif channel.startswith("UC"):
            base = f"https://www.youtube.com/channel/{channel}"
        else:
            base = f"https://www.youtube.com/@{channel}"
        listing = self._extract(base + "/videos", extract_flat="in_playlist", playlistend=limit)
        if channel.startswith("UC"):
            info, (tabs, subs) = await asyncio.gather(listing, asyncio.to_thread(_channel_tabs, channel))
        else:
            info = await listing
            tabs, subs = await asyncio.to_thread(_channel_tabs, info.get("channel_id") or "")
        items = [v for v in (_video_entry(e) for e in info.get("entries") or []) if v]
        thumbs = info.get("thumbnails") or []
        avatar = next((t["url"] for t in thumbs if t.get("id") == "avatar_uncropped"), None)
        banner = next((t["url"] for t in thumbs if t.get("id") == "banner_uncropped"), None)
        res = {
            "id": info.get("channel_id") or channel,
            "title": (info.get("channel") or info.get("title") or channel).removesuffix(" - Videos").removesuffix(" - Vidéos"),
            "subscribers": info.get("channel_follower_count") or subs,
            "description": (info.get("description") or "")[:600],
            "avatar": avatar or _best_thumb([t for t in thumbs if (t.get("width") or 0) ==
                                             (t.get("height") or -1)]),
            "banner": banner, "items": items, "tabs": tabs,
        }
        return self.cache.put(key, res)

    async def channel_tab(self, channel: str, tab: str, limit: int = 48) -> dict:
        """Contenu d'un onglet : vidéos (« streams ») ou listes de lecture (les autres)."""
        if not re.fullmatch(r"UC[\w-]{22}", channel) or tab not in TABS:
            return {"items": []}
        key = ("tab", channel, tab, limit)
        if (hit := self.cache.get(key, 1800)) is not None:
            return hit
        listing = self._extract(f"https://www.youtube.com/channel/{channel}/{tab}",
                                extract_flat="in_playlist", playlistend=limit)
        covers = {}
        if tab == "releases":
            info, covers = await asyncio.gather(listing, asyncio.to_thread(_release_covers, channel))
        else:
            info = await listing
        entries = [e for e in info.get("entries") or [] if e]
        if tab in ("videos", "streams"):
            # directs annoncés mais pas commencés : rien à lire
            items = [v for v in (_video_entry(e) for e in entries if e.get("live_status") != "is_upcoming") if v]
        else:
            items = [{"id": e["id"], "title": e.get("title") or "", "thumb": _best_thumb(e.get("thumbnails"), covers.get(e["id"], ""))}
                     for e in entries if e.get("id")]
        return self.cache.put(key, {"items": items})

    async def playlist(self, playlist_id: str, limit: int = 100) -> dict:
        if not re.fullmatch(r"[\w-]{10,64}", playlist_id):
            return {"title": "", "items": []}
        key = ("pl", playlist_id, limit)
        if (hit := self.cache.get(key, 1800)) is not None:
            return hit
        info = await self._extract(f"https://www.youtube.com/playlist?list={playlist_id}",
                                   extract_flat="in_playlist", playlistend=limit)
        # vidéos privées ou supprimées : sans durée ni chaîne
        items = [v for v in (_video_entry(e) for e in info.get("entries") or []
                             if e.get("duration") or e.get("channel") or e.get("live_status")) if v]
        return self.cache.put(key, {"title": info.get("title") or "", "items": items})

    async def shorts(self, topic: str = "", channel: str = "", limit: int = 40) -> dict:
        if channel:
            if not re.fullmatch(r"UC[\w-]{22}|@[\w.-]+", channel):
                return {"items": []}
            title, url = "Shorts", f"https://www.youtube.com/{'channel/' if channel[0] == 'U' else ''}{channel}/shorts"
        else:
            t = next((s for s in SHORTS if s["id"] == topic), SHORTS[0])
            topic, title, url = t["id"], t["title"], f"https://www.youtube.com/hashtag/{t['id']}/shorts"
        key = ("shorts", channel or topic, limit)
        if (hit := self.cache.get(key, 1800)) is not None:
            return hit
        info = await self._extract(url, extract_flat="in_playlist", playlistend=limit)
        items = [v for v in (_short_entry(e) for e in info.get("entries") or []) if v]
        return self.cache.put(key, {"title": title, "items": items})

    async def video(self, video_id: str, max_height: int = 720) -> dict:
        key = ("v", video_id, max_height)
        if (hit := self.cache.get(key, 3 * 3600)) is not None:
            return hit
        # « android_vr » fournit encore un MP4 progressif lisible sans jeton PO
        title, info = await asyncio.gather(
            asyncio.to_thread(_french_title, video_id),
            self._extract(f"https://www.youtube.com/watch?v={video_id}",
                          extractor_args={"youtube": {"player_client": ["default", "android_vr"]}}))
        formats = info.get("formats") or []
        # progressive (audio+video in one file) streams playable by a <video> tag
        prog = [f for f in formats if f.get("vcodec") not in (None, "none")
                and f.get("acodec") not in (None, "none") and f.get("url")
                and f.get("protocol", "https").startswith("http")
                and (f.get("ext") in ("mp4", "webm"))]
        prog.sort(key=_size)
        within = [f for f in prog if _size(f) <= max_height] or prog
        hls = [f for f in formats if "m3u8" in (f.get("protocol") or "")]
        best = within[-1] if within else None
        # HD pour le lecteur intégré : vidéo seule (H.264, MP4) + son seul (AAC, M4A), lus
        # ensemble et synchronisés par le shell. YouTube ne fournit plus de fichier
        # « tout-en-un » au-delà de 360p (et celui-ci est parfois refusé).
        def http_ok(f):
            return f.get("url") and (f.get("protocol") or "https").startswith("http")
        vids = [f for f in formats if http_ok(f) and f.get("ext") == "mp4"
                and str(f.get("vcodec") or "").startswith("avc1") and f.get("acodec") in (None, "none")
                and 0 < _size(f) <= max_height]
        # au-delà de 1080p, YouTube ne fournit que du VP9 / AV1 : VP9 (WebM) si demandé
        # (très lourd à décoder pour un Core 2 Duo, mais c'est un choix explicite)
        if max_height > 1080:
            vids += [f for f in formats if http_ok(f) and f.get("ext") == "webm"
                     and str(f.get("vcodec") or "").startswith("vp") and f.get("acodec") in (None, "none")
                     and 1080 < _size(f) <= max_height]
        # la définition choisie d'abord ; à définition égale, 30 images/s (décodage processeur)
        vids.sort(key=lambda f: (_size(f), (f.get("fps") or 30) <= 31, f.get("tbr") or 0))
        auds = [f for f in formats if http_ok(f) and f.get("ext") == "m4a"
                and str(f.get("acodec") or "").startswith("mp4a") and f.get("vcodec") in (None, "none")
                and "drc" not in str(f.get("format_id"))]
        # vidéos doublées : la langue d'origine d'abord, sinon la piste retenue serait celle d'un doublage quelconque
        auds.sort(key=lambda f: (f.get("language_preference") or -1, f.get("abr") or f.get("tbr") or 0))
        hd_v = vids[-1] if vids else None
        hd_a = auds[-1] if auds else None
        if hls and hls[0].get("http_headers"):
            self.http_headers = dict(hls[0]["http_headers"])
        res = {
            "id": video_id,
            "title": title or info.get("title"),
            "description": (info.get("description") or "")[:3000],
            "channel": info.get("channel") or info.get("uploader"),
            "channel_id": info.get("channel_id"),
            "channel_followers": info.get("channel_follower_count"),
            "duration": info.get("duration"),
            "views": info.get("view_count"),
            "likes": info.get("like_count"),
            "upload_date": info.get("upload_date"),
            "live": bool(info.get("is_live")),
            "thumb": _thumb(video_id, "maxresdefault"),
            "thumb_hq": _thumb(video_id, "hqdefault"),
            "stream": best["url"] if best else None,
            "stream_height": _size(best) if best else None,
            "video_hd": hd_v["url"] if hd_v and hd_a else None,
            "audio_hd": hd_a["url"] if hd_v and hd_a else None,
            "hd_height": _size(hd_v) if hd_v and hd_a else None,
            "audio_tracks": _audio_tracks(auds) if hd_v else [],
            "hls": next((f.get("manifest_url") for f in hls if f.get("manifest_url")), None)
            or (hls[-1]["url"] if hls else None),
            "watch_url": f"https://www.youtube.com/watch?v={video_id}",
            "chapters": [{"title": c.get("title"), "start": c.get("start_time")}
                         for c in info.get("chapters") or []],
            "subtitles": _subtitles(info),
        }
        return self.cache.put(key, res)

    async def suggest(self, session, q: str) -> list[str]:
        url = ("https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=fr&q="
               + urllib.parse.quote(q))
        try:
            async with session.get(url, timeout=5) as r:
                data = await r.json(content_type=None)
                return list(data[1])[:8]
        except Exception:
            return []
