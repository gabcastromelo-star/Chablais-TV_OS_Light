"""Play RTS : listes de l'API « Integration Layer » de la SRG (JSON). Aucun flux vidéo n'est lu ici : la lecture
passe par le lecteur officiel de la RTS, ou par son site quand elle ne permet pas de l'intégrer.
"""
from __future__ import annotations

import asyncio
import time
from urllib.parse import quote

import aiohttp
from .langues import N_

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
            hows = await asyncio.gather(*(self.resolve(m["urn"]) for m in ok(rows[0])), return_exceptions=True)
            for m, how in zip(ok(rows[0]), hows):
                m["site"] = not (isinstance(how, dict) and how.get("embed"))      # s'ouvre sur Play RTS
            topics = [{"id": t["id"], "title": t["title"]} for t in (topics_d.get("topicList", []) if isinstance(topics_d, dict) else [])]
            return {
                "live": ok(rows[0]),
                "rows": [r for r in [
                    {"id": "trending", "title": N_("À la une"), "items": ok(rows[1])},
                    {"id": "most", "title": N_("Les plus vus"), "items": ok(rows[2])},
                    {"id": "latest", "title": N_("Derniers épisodes"), "items": ok(rows[3])},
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
            reasons = {"GEOBLOCK": N_("Contenu réservé à la Suisse"), "LEGAL": N_("Indisponible pour raisons légales"),
                       "STARTDATE": N_("Pas encore disponible"), "ENDDATE": N_("N'est plus disponible"), "AGERATING18": N_("Réservé aux adultes (le soir)")}
            return {"error": reasons.get(ch["blockReason"], N_("Indisponible")), "web": web_url}
        if not ch:
            return {"error": N_("Cette vidéo n'est plus disponible"), "web": web_url}
        # noEmbed : la RTS réserve la vidéo à son site ; sinon elle passe par son lecteur à intégrer.
        # Aucune adresse de fichier vidéo n'est lue ni transmise.
        return {"embed": not ch.get("noEmbed", True), "web": web_url, "title": ch.get("title"),
                "live": "LIVESTREAM" in (ch.get("type") or "")}
