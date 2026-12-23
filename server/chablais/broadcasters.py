"""Télévisions publiques intégrées nativement : RTS (SRG SSR) et RTP (Portugal).

RTS : API publique « Integration Layer » de la SRG (JSON), flux HLS/MP4 non
chiffrés pour l'essentiel du catalogue ; les films et les directs RTS 1/2 sont
protégés (Widevine) et renvoient vers Play RTS dans le navigateur.

RTP : pas d'API publique ; on lit les pages de RTP Play (directs, programmes,
épisodes) et on décode les adresses de flux qu'elles contiennent. Beaucoup de
contenus TV sont réservés au Portugal : le flux répond alors 204, on le signale.
"""
from __future__ import annotations

import asyncio
import base64
import html as htmlmod
import re
import time
from urllib.parse import quote, unquote, urljoin

import aiohttp

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


class TTLCache:
    def __init__(self):
        self.d: dict = {}

    async def get(self, key, ttl, fn):
        hit = self.d.get(key)
        if hit and time.time() - hit[0] < ttl:
            return hit[1]
        val = await fn()
        self.d[key] = (time.time(), val)
        return val


# =========================================================================== RTS
class SRG:
    BASE = "https://il.srgssr.ch/integrationlayer/2.0"

    def __init__(self, http, bu: str = "rts"):
        self.http = http          # callable -> aiohttp.ClientSession
        self.bu = bu
        self.cache = TTLCache()

    async def _get(self, path: str, **params):
        async with self.http().get(f"{self.BASE}/{path}", params=params or None,
                                   headers={"User-Agent": UA}, timeout=aiohttp.ClientTimeout(total=15)) as r:
            if r.status == 404:
                return {}
            r.raise_for_status()
            return await r.json(content_type=None)

    @staticmethod
    def img(url: str | None, width: int = 640) -> str | None:
        if not url:
            return None
        return f"{url}/scale/width/{width}"

    def media(self, m: dict) -> dict:
        show = m.get("show") or {}
        live = m.get("type") == "LIVESTREAM" or m.get("type") == "SCHEDULED_LIVESTREAM"
        return {
            "urn": m.get("urn"), "title": m.get("title"), "show": show.get("title"),
            "show_urn": show.get("urn"), "date": m.get("date"),
            "duration": round((m.get("duration") or 0) / 1000) or None,
            "thumb": self.img(m.get("imageUrl")), "thumb_hq": self.img(m.get("imageUrl"), 1280),
            "description": m.get("description") or m.get("lead") or show.get("lead"),
            "live": live, "valid_to": m.get("validTo"),
        }

    async def _list(self, path, page=24, **kw):
        d = await self._get(path, pageSize=page, **kw)
        return [self.media(m) for m in d.get("mediaList", d.get("searchResultMediaList", []))
                if m.get("mediaType", "VIDEO") == "VIDEO"]

    async def home(self) -> dict:
        async def build():
            bu = self.bu
            topics_d, *rows = await asyncio.gather(
                self._get(f"{bu}/topicList/tv.json"),
                self._list(f"{bu}/mediaList/video/livestreams.json"),
                self._list(f"{bu}/mediaList/video/trending.json"),
                self._list(f"{bu}/mediaList/video/mostClicked.json"),
                self._list(f"{bu}/mediaList/video/latestEpisodes.json", 30),
                return_exceptions=True)
            ok = lambda x: x if isinstance(x, list) else []
            topics = [{"id": t["id"], "title": t["title"]} for t in (topics_d.get("topicList", []) if isinstance(topics_d, dict) else [])]
            return {
                "live": ok(rows[0]),
                "rows": [r for r in [
                    {"id": "trending", "title": "À la une", "items": ok(rows[1])},
                    {"id": "most", "title": "Les plus vus", "items": ok(rows[2])},
                    {"id": "latest", "title": "Derniers épisodes", "items": ok(rows[3])},
                ] if r["items"]],
                "topics": topics,
            }
        return await self.cache.get("home", 600, build)

    async def topic(self, tid: str) -> list:
        return await self.cache.get(("topic", tid), 900,
                                    lambda: self._list(f"{self.bu}/mediaList/video/latestByTopic/{tid}.json", 40))

    async def search(self, q: str) -> list:
        return await self._list(f"{self.bu}/searchResultMediaList", 40, q=q,
                                includeAggregations="false", includeSuggestions="false")

    async def shows(self) -> list:
        async def build():
            out, nxt, n = [], None, 0
            path = f"{self.bu}/showList/tv/alphabetical.json"
            while n < 6:
                d = await self._get(path, pageSize="unlimited") if nxt is None else await self._get(nxt.split("/integrationlayer/2.0/", 1)[1])
                for s in d.get("showList", []):
                    out.append({"urn": s.get("urn"), "id": s.get("id"), "title": s.get("title"),
                                "thumb": self.img(s.get("imageUrl"), 480), "description": s.get("lead") or s.get("description")})
                nxt = d.get("next")
                n += 1
                if not nxt:
                    break
            return out
        return await self.cache.get("shows", 3600 * 6, build)

    async def show(self, urn: str) -> dict:
        d = await self._get(f"episodeComposition/latestByShow/byUrn/{urn}.json", pageSize=40)
        s = d.get("show", {})
        items = []
        for ep in d.get("episodeList", []):
            for m in ep.get("mediaList", [])[:1]:
                it = self.media({**m, "show": s})
                items.append(it)
        return {"urn": urn, "title": s.get("title"), "description": s.get("lead") or s.get("description"),
                "banner": self.img(s.get("bannerImageUrl") or s.get("imageUrl"), 1280), "items": items}

    async def resolve(self, urn: str) -> dict:
        d = await self._get(f"mediaComposition/byUrn/{urn}.json", onlyChapters="true")
        chapters = d.get("chapterList", [])
        ch = next((c for c in chapters if c.get("urn") == urn), chapters[0] if chapters else {})
        web_url = f"https://www.rts.ch/play/tv/-/video/-?urn={quote(urn)}"
        if ch.get("blockReason"):
            reasons = {"GEOBLOCK": "Contenu réservé à la Suisse", "LEGAL": "Indisponible pour raisons légales",
                       "STARTDATE": "Pas encore disponible", "ENDDATE": "N'est plus disponible", "AGERATING18": "Réservé aux adultes (le soir)"}
            return {"error": reasons.get(ch["blockReason"], "Indisponible"), "web": web_url}
        res = [r for r in ch.get("resourceList", []) if not r.get("drmList") and r.get("tokenType", "NONE") == "NONE"]
        live = "DVR" in "".join(r.get("protocol", "") for r in ch.get("resourceList", [])) or d.get("chapterList", [{}])[0].get("type") == "LIVESTREAM"
        if not res:
            return {"drm": True, "web": web_url, "title": ch.get("title"),
                    "error": "Ce programme est chiffré (DRM) : il se regarde dans Play RTS, ouvert en plein écran dans Chrome avec Widevine."}
        q = {"HD": 2, "SD": 1}
        mp4 = sorted([r for r in res if r.get("protocol") == "HTTPS"], key=lambda r: q.get(r.get("quality"), 0), reverse=True)
        hls = sorted([r for r in res if r.get("protocol", "").startswith("HLS")], key=lambda r: q.get(r.get("quality"), 0), reverse=True)
        return {
            "title": ch.get("title"), "subtitle": (d.get("show") or {}).get("title"),
            "poster": self.img(ch.get("imageUrl"), 1280), "live": live,
            "src": mp4[0]["url"] if mp4 and not live else None,
            "hls": hls[0]["url"] if hls else None,
            "duration": round((ch.get("duration") or 0) / 1000) or None,
            "web": web_url,
        }


# =========================================================================== RTP
RTP_TV = [
    ("rtp1", "RTP 1", "#1b6fd8"), ("rtp2", "RTP 2", "#6b3fd1"), ("rtpnoticias", "RTP Notícias", "#d6402f"),
    ("rtpmemoria", "RTP Memória", "#8a6d3b"), ("rtpmundo", "RTP Internacional", "#0e9f8a"),
    ("rtpafrica", "RTP África", "#e08a1e"), ("rtpacores", "RTP Açores", "#2a8bd1"), ("rtpmadeira", "RTP Madeira", "#c2346d"),
]
RTP_RADIO = [
    ("antena1", "Antena 1", "#2fb36b"), ("antena2", "Antena 2", "#7a5af0"), ("antena3", "Antena 3", "#ff8a3d"),
    ("antena1fado", "Antena 1 Fado", "#a8325e"), ("antena2opera", "Antena 2 Ópera", "#5865d6"),
    ("antena2jazzin", "Antena 2 Jazzin", "#2b7a99"), ("radiolusitania", "Rádio Lusitânia", "#c5772a"),
]


class RTP:
    BASE = "https://www.rtp.pt"

    def __init__(self, http):
        self.http = http
        self.cache = TTLCache()

    async def _page(self, path: str) -> str:
        url = path if path.startswith("http") else self.BASE + path
        async with self.http().get(url, headers={"User-Agent": UA, "Accept-Language": "pt-PT,pt;q=0.9"},
                                   timeout=aiohttp.ClientTimeout(total=20)) as r:
            r.raise_for_status()
            return await r.text()

    async def _status(self, url: str) -> int:
        """204 = refusé (géo-blocage). Le CDN répond parfois 204 par intermittence :
        on réessaie une fois avant de conclure."""
        status = 0
        for attempt in range(2):
            try:
                async with self.http().get(url, headers={"User-Agent": UA, "Referer": "https://www.rtp.pt/",
                                                         "Origin": "https://www.rtp.pt"},
                                           timeout=aiohttp.ClientTimeout(total=10)) as r:
                    status = r.status
            except Exception:
                status = 0
            if status == 200:
                break
            await asyncio.sleep(0.4)
        return status

    @staticmethod
    def _decoded_urls(page: str) -> list[str]:
        out = []
        for arr in re.findall(r'atob\(\s*decodeURIComponent\(\[([^\]]*)\]\.join\(""\)', page):
            b = unquote("".join(re.findall(r'"([^"]*)"', arr)))
            try:
                out.append(base64.b64decode(b + "=" * (-len(b) % 4)).decode())
            except Exception:
                pass
        return out

    def channels(self) -> dict:
        mk = lambda lst, kind: [{"id": i, "name": n, "color": c, "kind": kind} for i, n, c in lst]
        return {"tv": mk(RTP_TV, "tv"), "radio": mk(RTP_RADIO, "radio")}

    async def live(self, cid: str) -> dict:
        page = await self.cache.get(("live", cid), 1800, lambda: self._page(f"/play/direto/{cid}"))
        m = re.search(r'hls_url\s*=\s*"([^"]+)"', page) or re.search(r'(https://[^"\']+\.m3u8[^"\']*)', page)
        if not m:
            enc = [u for u in self._decoded_urls(page) if "m3u8" in u]
            if not enc:
                return {"error": "Flux introuvable"}
            url = enc[0]
        else:
            url = m.group(1)
        status = await self._status(url)
        if status == 204 or status == 403:
            return {"error": "Chaîne réservée au Portugal (géo-blocage RTP)", "geo": True}
        if await self._is_drm(url):
            return {"error": "Cette chaîne est chiffrée (DRM) : elle se regarde sur RTP Play, ouvert en plein écran dans Chrome.",
                    "drm": True}
        return {"hls": url, "live": True}

    async def _is_drm(self, master: str) -> bool:
        """Lit la première variante : EXT-X-KEY SAMPLE-AES = FairPlay/Widevine."""
        hdrs = {"User-Agent": UA, "Referer": "https://www.rtp.pt/", "Origin": "https://www.rtp.pt"}
        try:
            async with self.http().get(master, headers=hdrs, timeout=aiohttp.ClientTimeout(total=10)) as r:
                text = await r.text()
            if "#EXT-X-STREAM-INF" in text:
                variant = next((l for l in text.splitlines() if l and not l.startswith("#")), None)
                if variant:
                    async with self.http().get(urljoin(str(r.url), variant), headers=hdrs,
                                               timeout=aiohttp.ClientTimeout(total=10)) as r2:
                        text = await r2.text()
            return "SAMPLE-AES" in text or "skd://" in text or "KEYFORMAT=\"urn:uuid" in text
        except Exception:
            return False

    async def programs(self) -> list:
        async def build():
            page = await self._page("/play/")
            seen, out = set(), []
            for pid, slug, title in re.findall(r'href="(?:https://www\.rtp\.pt)?/play/(p\d+)/([a-z0-9-]+)"[^>]*title="Aceder a:? ([^"]+)"', page):
                if pid in seen:
                    continue
                seen.add(pid)
                out.append({"id": pid, "slug": slug, "title": htmlmod.unescape(title)})
            # vignettes : og:image de chaque programme (en parallèle, mises en cache)
            async def thumb(p):
                try:
                    info = await self.program(p["id"], p["slug"], episodes=False)
                    p["thumb"] = info.get("thumb")
                    p["description"] = info.get("description")
                except Exception:
                    pass
            await asyncio.gather(*(thumb(p) for p in out[:48]))
            return out
        return await self.cache.get("programs", 3600 * 3, build)

    async def program(self, pid: str, slug: str = "-", episodes: bool = True) -> dict:
        page = await self.cache.get(("prog", pid), 1800, lambda: self._page(f"/play/{pid}/{slug}"))
        meta = lambda prop: (re.search(rf'<meta property="og:{prop}" content="([^"]*)"', page) or [None, None])[1]
        info = {"id": pid, "slug": slug, "title": htmlmod.unescape(meta("title") or slug),
                "thumb": meta("image"), "description": htmlmod.unescape(meta("description") or "")}
        if episodes:
            eps, seen = [], set()
            for block in re.findall(r'<article[^>]*episode-article[^>]*>(.*?)</article>', page, re.S):
                a = re.search(r'href="(/play/p\d+/e(\d+)/[^"]*)"', block)
                if not a or a.group(2) in seen:
                    continue
                seen.add(a.group(2))
                img = re.search(r'<img[^>]+src="([^"]+)"', block)
                ep = re.search(r'class="episode">([^<]*)<', block)
                date = re.search(r'class="episode-date">([^<]*)<', block)
                eps.append({"path": a.group(1), "id": a.group(2), "thumb": img and img.group(1),
                            "title": " · ".join(x for x in [ep and ep.group(1).strip(), date and date.group(1).strip()] if x) or info["title"]})
            if not eps:
                a = re.search(rf'href="(/play/{pid}/e(\d+)/[^"]*)"', page)
                if a:
                    eps.append({"path": a.group(1), "id": a.group(2), "thumb": info["thumb"], "title": "Dernier épisode"})
            info["episodes"] = eps
        return info

    async def episode(self, path: str) -> dict:
        if not re.match(r"^/play/p\d+/e\d+/[\w-]*$", path):
            return {"error": "Épisode invalide"}
        page = await self._page(path)
        pid = path.split("/")[2]
        # chaque page contient aussi les flux d'un vieux programme de démonstration (p1525) :
        # les lire donnerait une autre émission, ou rien
        urls = [u for u in self._decoded_urls(page) if "/p1525/" not in u or pid == "p1525"]
        hls = [u for u in urls if u.startswith("http") and "m3u8" in u and "drm" not in u]
        mp4 = [u for u in urls if u.startswith("/") and u.endswith(".mp4")]
        title = (re.search(r'<meta property="og:title" content="([^"]*)"', page) or [None, ""])[1]
        if not hls and any("/drm-" in u for u in urls):
            return {"error": "Épisode chiffré (DRM) : il se regarde sur RTP Play dans Chrome.", "drm": True, "web": self.BASE + path}
        if not hls and not mp4:
            return {"error": "Flux introuvable (contenu protégé ?)", "web": self.BASE + path}
        # on préfère le flux qui contient l'identifiant du programme
        hls.sort(key=lambda u: (pid not in u, "streaming-vod" not in u))
        url = hls[0] if hls else "https://streaming-vod.rtp.pt" + mp4[0]
        status = await self._status(url)
        if status in (204, 403):
            return {"error": "Épisode réservé au Portugal (géo-blocage RTP)", "geo": True, "web": self.BASE + path}
        if await self._is_drm(url):
            return {"error": "Épisode chiffré (DRM) : il se regarde sur RTP Play dans Chrome.", "drm": True, "web": self.BASE + path}
        # sous-titres : fichier WebVTT à part, annoncé par la page — vtt: [['PT','Português adaptado','https://…']]
        block = re.search(r"\bvtt:\s*\[(\[.*?\])\]", page, re.S)
        subs = [{"lang": lang.lower(), "label": htmlmod.unescape(label), "url": u}
                for lang, label, u in re.findall(r"\['([^']*)','([^']*)','(https://[^']+\.vtt)'\]", block.group(1) if block else "")]
        return {"hls": url, "title": htmlmod.unescape(title), "web": self.BASE + path, "subtitles": subs}
