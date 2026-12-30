"""YouTube par ses seules voies publiques officielles, sans clé ni compte.

- flux de chaîne (Atom) : https://www.youtube.com/feeds/videos.xml?channel_id=…  → 15 dernières vidéos
- oEmbed : titre, chaîne et image d'une vidéo dont on a le lien
- lecture : lecteur intégré de YouTube (shell/js/core/ytplayer.js)

Aucune page de YouTube n'est lue ni analysée, et aucun flux vidéo n'est demandé. YouTube n'offre pas de
recherche sans clé : celle de la TV porte sur les chaînes suivies et proposées.
"""
from __future__ import annotations

import asyncio
import re
import time
import unicodedata
import xml.etree.ElementTree as ET

from aiohttp import ClientTimeout

FEED = "https://www.youtube.com/feeds/videos.xml"
OEMBED = "https://www.youtube.com/oembed"
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015", "m": "http://search.yahoo.com/mrss/"}
CHANNEL = re.compile(r"UC[\w-]{22}")
TTL = 900                       # durée de validité annoncée par YouTube pour ses flux

# Chaînes proposées tant que l'on n'en suit pas, et dans « Ajouter une chaîne »
SUGGESTED = [
    ("UCwI-JbGNsojunnHbFAc0M4Q", "ARTE"),
    ("UCENv8pH4LkzvuSV_qHIcslg", "C'est pas sorcier"),
    ("UCaNlbnghtwlsGF-KzAFThqA", "ScienceEtonnante"),
    ("UCP46_MXP_WG_auH88FnfS1A", "Nota Bene"),
    ("UCCCPCZNChQdGa9EkATeye4g", "FRANCE 24"),
    ("UCpVm7bg6pXKo1Pr6k5kxG9A", "National Geographic"),
    ("UCSJ4gkVC6NrvII8umztf0Ow", "Lofi Girl"),
    ("UCLA_DiR1FfKNvjuUpBHmylQ", "NASA"),
    ("UCpcTrCXblq78GZrTUTLWeBw", "FIFA"),
    ("UCSMOQeBJ2RAnuFungnQOxLg", "Blender"),
]


def suggested() -> list[dict]:
    return [{"id": i, "title": t} for i, t in SUGGESTED]


def _plain(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text.lower()) if not unicodedata.combining(c))


def channel_id(text: str) -> str | None:
    """Identifiant de chaîne dans ce qui est collé : l'identifiant seul, ou un lien …/channel/UC…"""
    m = CHANNEL.search(text or "")
    return m[0] if m else None


_VTT_TIME = re.compile(r"((?:\d+:)?\d+:\d+\.\d+)\s+-->\s+((?:\d+:)?\d+:\d+\.\d+)")


def _vtt_seconds(t: str) -> float:
    total = 0.0
    for part in t.split(":"):
        total = total * 60 + float(part)
    return total


def clean_vtt(text: str) -> str:
    """Sous-titres lisibles : texte centré en bas, sans doublon. Certains fichiers portent des
    positions, des couleurs et des lignes répétées."""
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


def parse_feed(text: str) -> dict:
    root = ET.fromstring(text)
    find = lambda node, path: (node.findtext(path, "", NS) or "").strip()
    link = root.find("a:author/a:uri", NS)
    cid = channel_id(link.text if link is not None else "") or ""
    title, items = find(root, "a:title"), []
    for e in root.findall("a:entry", NS):
        vid = find(e, "yt:videoId")
        if not re.fullmatch(r"[\w-]{11}", vid):
            continue
        href = e.find("a:link", NS)
        stats = e.find("m:group/m:community/m:statistics", NS)
        views = stats.get("views", "") if stats is not None else ""
        items.append({
            "id": vid, "title": find(e, "a:title"), "channel": title, "channel_id": cid,
            "published": find(e, "a:published"), "views": int(views) if views.isdigit() else None,
            "description": find(e, "m:group/m:description")[:3000],
            "short": href is not None and "/shorts/" in href.get("href", ""),
            "thumb": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg", "thumb_hq": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
        })
    return {"id": cid, "title": title, "items": items}


class YouTube:
    def __init__(self):
        self._feeds: dict[str, tuple[float, dict]] = {}
        self._links: dict[str, dict] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    async def channel(self, session, cid: str) -> dict:
        """Les 15 dernières vidéos d'une chaîne, Shorts compris (YouTube n'en donne pas plus sans clé)."""
        if not CHANNEL.fullmatch(cid or ""):
            raise ValueError("Cette chaîne n'est pas reconnue")
        async with self._locks.setdefault(cid, asyncio.Lock()):
            hit = self._feeds.get(cid)
            if hit and time.time() - hit[0] < TTL:
                return hit[1]
            try:
                async with session.get(FEED, params={"channel_id": cid}, timeout=ClientTimeout(total=12)) as r:
                    if r.status == 404:
                        raise ValueError("Cette chaîne n'existe pas")
                    r.raise_for_status()
                    data = parse_feed(await r.text())
            except ValueError:
                raise
            except Exception:
                if hit:                 # YouTube ne répond pas : la dernière liste connue vaut mieux que rien
                    return hit[1]
                raise RuntimeError("YouTube ne répond pas. Vérifiez la connexion Internet.") from None
            data["id"] = cid
            self._feeds[cid] = (time.time(), data)
            return data

    async def channels(self, session, ids: list[str]) -> list[dict]:
        """Plusieurs chaînes, quatre à la fois ; celles qui ne répondent pas sont laissées de côté."""
        gate = asyncio.Semaphore(4)

        async def one(cid):
            async with gate:
                return await self.channel(session, cid)
        found = await asyncio.gather(*(one(i) for i in ids), return_exceptions=True)
        return [c for c in found if isinstance(c, dict)]

    async def latest(self, session, ids: list[str], short: bool = False, limit: int = 40) -> list[dict]:
        """Nouveautés de ces chaînes, de la plus récente à la plus ancienne."""
        # quelques vidéos par chaîne : une chaîne d'information en publie plusieurs par heure et cacherait les autres
        each = max(3, limit // max(1, len(ids)))
        items = [v for c in await self.channels(session, ids) for v in [x for x in c["items"] if x["short"] == short][:each]]
        return sorted(items, key=lambda v: v["published"], reverse=True)[:limit]

    async def search(self, session, q: str, ids: list[str]) -> list[dict]:
        words = _plain(q).split()
        items = [v for c in await self.channels(session, ids) for v in c["items"]]
        rank = lambda v: (all(w in _plain(v["title"]) for w in words), v["published"])
        return sorted((v for v in items if all(w in _plain(f"{v['title']} {v['channel']}") for w in words)), key=rank, reverse=True)[:40]

    async def video(self, session, vid: str) -> dict:
        """Fiche d'une vidéo : celle du flux de sa chaîne si on l'a, sinon titre et chaîne par oEmbed."""
        if not re.fullmatch(r"[\w-]{11}", vid or ""):
            raise ValueError("Vidéo inconnue")
        for _, data in self._feeds.values():
            for v in data["items"]:
                if v["id"] == vid:
                    return v
        if vid not in self._links:
            async with session.get(OEMBED, params={"url": f"https://www.youtube.com/watch?v={vid}", "format": "json"},
                                   timeout=ClientTimeout(total=10)) as r:
                if r.status != 200:
                    raise ValueError("Vidéo privée ou supprimée")
                d = await r.json(content_type=None)
            self._links[vid] = {"id": vid, "title": d.get("title") or "", "channel": d.get("author_name") or "", "description": ""}
        return self._links[vid]

    def clear(self):
        self._feeds.clear()
        self._links.clear()
