"""YouTube backend built on yt-dlp: search, shelves, channels, streams.

Everything blocking runs in a thread pool.  Results are cached briefly so the
TV interface feels instant when navigating back and forth.
"""
from __future__ import annotations

import asyncio
import time
import urllib.parse

try:
    import yt_dlp  # type: ignore
except ImportError:  # pragma: no cover
    yt_dlp = None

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
    """Sous-titres WebVTT : ceux de l'auteur d'abord, puis les automatiques (traduits par YouTube)."""
    out, seen = [], set()
    for auto, table in ((False, info.get("subtitles") or {}), (True, info.get("automatic_captions") or {})):
        for code, tracks in table.items():
            base = code.split("-")[0]
            if base not in SUB_LANGS or base in seen or code.endswith("-orig") and auto is False:
                continue
            vtt = next((t for t in tracks if t.get("ext") == "vtt" and t.get("url")), None)
            if not vtt:
                continue
            seen.add(base)
            out.append({"lang": base, "label": SUB_LANGS[base] + (" (auto)" if auto else ""), "url": vtt["url"], "auto": auto})
    order = list(SUB_LANGS)
    return sorted(out, key=lambda t: (t["auto"], order.index(t["lang"])))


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
        self.available = yt_dlp is not None
        self.http_headers = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                             "(KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36"}

    def _ydl(self, **opts):
        base = {"quiet": True, "no_warnings": True, "skip_download": True,
                "socket_timeout": 15,
                # moteur JavaScript pour les signatures YouTube : deno (ISO) ou node (poste de dev)
                "js_runtimes": {"deno": {}, "node": {}}}
        base.update(opts)
        return yt_dlp.YoutubeDL(base)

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
        info = await self._extract(base + "/videos", extract_flat="in_playlist", playlistend=limit)
        items = [v for v in (_video_entry(e) for e in info.get("entries") or []) if v]
        thumbs = info.get("thumbnails") or []
        avatar = next((t["url"] for t in thumbs if t.get("id") == "avatar_uncropped"), None)
        banner = next((t["url"] for t in thumbs if t.get("id") == "banner_uncropped"), None)
        res = {
            "id": info.get("channel_id") or channel,
            "title": (info.get("channel") or info.get("title") or channel).removesuffix(" - Videos"),
            "subscribers": info.get("channel_follower_count"),
            "description": (info.get("description") or "")[:600],
            "avatar": avatar or _best_thumb([t for t in thumbs if (t.get("width") or 0) ==
                                             (t.get("height") or -1)]),
            "banner": banner, "items": items,
        }
        return self.cache.put(key, res)

    async def video(self, video_id: str, max_height: int = 720) -> dict:
        key = ("v", video_id, max_height)
        if (hit := self.cache.get(key, 3 * 3600)) is not None:
            return hit
        # « android_vr » fournit encore un MP4 progressif lisible sans jeton PO
        info = await self._extract(f"https://www.youtube.com/watch?v={video_id}",
                                   extractor_args={"youtube": {"player_client": ["default", "android_vr"]}})
        formats = info.get("formats") or []
        # progressive (audio+video in one file) streams playable by a <video> tag
        prog = [f for f in formats if f.get("vcodec") not in (None, "none")
                and f.get("acodec") not in (None, "none") and f.get("url")
                and f.get("protocol", "https").startswith("http")
                and (f.get("ext") in ("mp4", "webm"))]
        prog.sort(key=lambda f: f.get("height") or 0)
        within = [f for f in prog if (f.get("height") or 0) <= max_height] or prog
        hls = [f for f in formats if "m3u8" in (f.get("protocol") or "")]
        best = within[-1] if within else None
        # HD pour le lecteur intégré : vidéo seule (H.264, MP4) + son seul (AAC, M4A), lus
        # ensemble et synchronisés par le shell. YouTube ne fournit plus de fichier
        # « tout-en-un » au-delà de 360p (et celui-ci est parfois refusé).
        def http_ok(f):
            return f.get("url") and (f.get("protocol") or "https").startswith("http")
        vids = [f for f in formats if http_ok(f) and f.get("ext") == "mp4"
                and str(f.get("vcodec") or "").startswith("avc1") and f.get("acodec") in (None, "none")
                and 0 < (f.get("height") or 0) <= max_height]
        # au-delà de 1080p, YouTube ne fournit que du VP9 / AV1 : VP9 (WebM) si demandé
        # (très lourd à décoder pour un Core 2 Duo, mais c'est un choix explicite)
        if max_height > 1080:
            vids += [f for f in formats if http_ok(f) and f.get("ext") == "webm"
                     and str(f.get("vcodec") or "").startswith("vp") and f.get("acodec") in (None, "none")
                     and 1080 < (f.get("height") or 0) <= max_height]
        # la définition choisie d'abord ; à définition égale, 30 images/s (décodage processeur)
        vids.sort(key=lambda f: (f.get("height") or 0, (f.get("fps") or 30) <= 31, f.get("tbr") or 0))
        auds = [f for f in formats if http_ok(f) and f.get("ext") == "m4a"
                and str(f.get("acodec") or "").startswith("mp4a") and f.get("vcodec") in (None, "none")
                and "drc" not in str(f.get("format_id"))]
        auds.sort(key=lambda f: f.get("abr") or f.get("tbr") or 0)
        hd_v = vids[-1] if vids else None
        hd_a = auds[-1] if auds else None
        if hls and hls[0].get("http_headers"):
            self.http_headers = dict(hls[0]["http_headers"])
        res = {
            "id": video_id,
            "title": info.get("title"),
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
            "stream_height": best.get("height") if best else None,
            "video_hd": hd_v["url"] if hd_v and hd_a else None,
            "audio_hd": hd_a["url"] if hd_v and hd_a else None,
            "hd_height": hd_v.get("height") if hd_v and hd_a else None,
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
