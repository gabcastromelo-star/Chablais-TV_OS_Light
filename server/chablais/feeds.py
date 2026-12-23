"""Online sources: weather (Open-Meteo), radio (Radio Browser), IPTV (M3U),
podcasts (Apple directory + RSS) and a reader-mode page extractor."""
from __future__ import annotations

import asyncio
import html
import re
import time
import unicodedata
import urllib.parse
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

UA = {"User-Agent": "ChablaisOS/1.0 (TV shell)"}
_cache: dict = {}


def cached(key, ttl):
    hit = _cache.get(key)
    return hit[1] if hit and time.time() - hit[0] < ttl else None


def store(key, value):
    _cache[key] = (time.time(), value)
    return value


async def get_json(session, url, ttl=600, **kw):
    if (hit := cached(url, ttl)) is not None:
        return hit
    async with session.get(url, headers=UA, timeout=12, **kw) as r:
        r.raise_for_status()
        return store(url, await r.json(content_type=None))


async def get_text(session, url, ttl=600):
    if (hit := cached(("t", url), ttl)) is not None:
        return hit
    async with session.get(url, headers=UA, timeout=15) as r:
        r.raise_for_status()
        raw = await r.read()
        return store(("t", url), raw.decode(r.charset or "utf-8", "replace"))


# ---------------------------------------------------------------- weather
WMO = {
    0: ("Ciel dégagé", "sun"), 1: ("Peu nuageux", "sun-cloud"), 2: ("Partiellement nuageux", "sun-cloud"),
    3: ("Couvert", "cloud"), 45: ("Brouillard", "fog"), 48: ("Brouillard givrant", "fog"),
    51: ("Bruine légère", "drizzle"), 53: ("Bruine", "drizzle"), 55: ("Bruine dense", "drizzle"),
    61: ("Pluie faible", "rain"), 63: ("Pluie", "rain"), 65: ("Forte pluie", "rain"),
    66: ("Pluie verglaçante", "rain"), 67: ("Pluie verglaçante", "rain"),
    71: ("Neige faible", "snow"), 73: ("Neige", "snow"), 75: ("Forte neige", "snow"), 77: ("Grésil", "snow"),
    80: ("Averses", "rain"), 81: ("Averses", "rain"), 82: ("Fortes averses", "rain"),
    85: ("Averses de neige", "snow"), 86: ("Averses de neige", "snow"),
    95: ("Orage", "storm"), 96: ("Orage et grêle", "storm"), 99: ("Orage et grêle", "storm"),
}


def _wmo(code):
    label, icon = WMO.get(int(code or 0), ("—", "cloud"))
    return {"code": code, "label": label, "icon": icon}


async def weather(session, loc: dict) -> dict:
    url = ("https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
           "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,"
           "wind_speed_10m,is_day,precipitation"
           "&hourly=temperature_2m,weather_code,precipitation_probability"
           "&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,"
           "precipitation_probability_max,uv_index_max"
           "&timezone=auto&forecast_days=7").format(**loc)
    try:
        d = await get_json(session, url, ttl=900)
    except Exception:
        return mock_weather(loc)
    cur = d["current"]
    now_iso = cur["time"][:13]
    hours = d["hourly"]
    start = next((i for i, t in enumerate(hours["time"]) if t[:13] >= now_iso), 0)
    return {
        "location": loc, "mock": False,
        "current": {"temp": cur["temperature_2m"], "feels": cur["apparent_temperature"],
                    "humidity": cur["relative_humidity_2m"], "wind": cur["wind_speed_10m"],
                    "is_day": cur.get("is_day", 1), "precip": cur.get("precipitation"),
                    **_wmo(cur["weather_code"])},
        "hourly": [{"time": hours["time"][i], "temp": hours["temperature_2m"][i],
                    "rain": hours["precipitation_probability"][i], **_wmo(hours["weather_code"][i])}
                   for i in range(start, min(start + 24, len(hours["time"])))],
        "daily": [{"date": d["daily"]["time"][i], "max": d["daily"]["temperature_2m_max"][i],
                   "min": d["daily"]["temperature_2m_min"][i],
                   "rain": d["daily"]["precipitation_probability_max"][i],
                   "uv": d["daily"]["uv_index_max"][i],
                   "sunrise": d["daily"]["sunrise"][i], "sunset": d["daily"]["sunset"][i],
                   **_wmo(d["daily"]["weather_code"][i])} for i in range(len(d["daily"]["time"]))],
    }


def mock_weather(loc):
    import datetime as dt
    now = dt.datetime.now().replace(minute=0, second=0, microsecond=0)
    codes = [1, 2, 3, 61, 0, 2, 71]
    return {
        "location": loc, "mock": True,
        "current": {"temp": 6.4, "feels": 3.9, "humidity": 71, "wind": 9.3, "is_day": 1,
                    "precip": 0, **_wmo(2)},
        "hourly": [{"time": (now + dt.timedelta(hours=i)).isoformat()[:16], "temp": 6 + (i % 7) - 2,
                    "rain": (i * 13) % 60, **_wmo(codes[i % 7])} for i in range(24)],
        "daily": [{"date": (now + dt.timedelta(days=i)).date().isoformat(), "max": 8 + i % 4,
                   "min": 1 + i % 3, "rain": (i * 17) % 80, "uv": 2,
                   "sunrise": now.date().isoformat() + "T07:58", "sunset": now.date().isoformat() + "T16:52",
                   **_wmo(codes[i])} for i in range(7)],
    }


async def geocode(session, q: str) -> list[dict]:
    url = ("https://geocoding-api.open-meteo.com/v1/search?count=8&language=fr&name="
           + urllib.parse.quote(q))
    try:
        d = await get_json(session, url, ttl=86400)
    except Exception:
        return []
    return [{"name": r["name"], "lat": r["latitude"], "lon": r["longitude"],
             "country": r.get("country", ""), "admin": r.get("admin1", "")}
            for r in d.get("results") or []]


# ---------------------------------------------------------------- radio
RADIO_API = "https://de1.api.radio-browser.info/json"
FALLBACK_STATIONS = [
    {"id": "fip", "name": "FIP", "url": "https://icecast.radiofrance.fr/fip-hifi.aac",
     "tags": "éclectique, jazz", "country": "FR", "favicon": ""},
    {"id": "inter", "name": "France Inter", "url": "https://icecast.radiofrance.fr/franceinter-midfi.mp3",
     "tags": "généraliste", "country": "FR", "favicon": ""},
    {"id": "info", "name": "franceinfo", "url": "https://icecast.radiofrance.fr/franceinfo-midfi.mp3",
     "tags": "info", "country": "FR", "favicon": ""},
    {"id": "culture", "name": "France Culture", "url": "https://icecast.radiofrance.fr/franceculture-midfi.mp3",
     "tags": "culture", "country": "FR", "favicon": ""},
    {"id": "musique", "name": "France Musique", "url": "https://icecast.radiofrance.fr/francemusique-midfi.mp3",
     "tags": "classique", "country": "FR", "favicon": ""},
    {"id": "couleur3", "name": "Couleur 3", "url": "https://stream.srg-ssr.ch/m/couleur3/mp3_128",
     "tags": "pop, électro", "country": "CH", "favicon": ""},
    {"id": "la1ere", "name": "RTS La Première", "url": "https://stream.srg-ssr.ch/m/la-1ere/mp3_128",
     "tags": "généraliste", "country": "CH", "favicon": ""},
    {"id": "mouv", "name": "Mouv'", "url": "https://icecast.radiofrance.fr/mouv-midfi.mp3",
     "tags": "hip-hop", "country": "FR", "favicon": ""},
]


def _station(s):
    return {"id": s.get("stationuuid"), "name": (s.get("name") or "").strip(),
            "url": s.get("url_resolved") or s.get("url"), "favicon": s.get("favicon") or "",
            "tags": ", ".join((s.get("tags") or "").split(",")[:3]), "country": s.get("countrycode"),
            "codec": s.get("codec"), "bitrate": s.get("bitrate")}


async def radio_top(session, country="FR", limit=40):
    url = (f"{RADIO_API}/stations/search?countrycode={country}&order=clickcount&reverse=true"
           f"&hidebroken=true&limit={limit}")
    try:
        return [_station(s) for s in await get_json(session, url, ttl=3600)]
    except Exception:
        return [s for s in FALLBACK_STATIONS if s["country"] == country] or FALLBACK_STATIONS


async def radio_search(session, q, limit=40):
    url = (f"{RADIO_API}/stations/search?name={urllib.parse.quote(q)}&order=clickcount"
           f"&reverse=true&hidebroken=true&limit={limit}")
    try:
        return [_station(s) for s in await get_json(session, url, ttl=600)]
    except Exception:
        ql = q.lower()
        return [s for s in FALLBACK_STATIONS if ql in s["name"].lower() or ql in s["tags"]]


async def radio_tag(session, tag, limit=40):
    url = (f"{RADIO_API}/stations/search?tag={urllib.parse.quote(tag)}&order=clickcount"
           f"&reverse=true&hidebroken=true&limit={limit}")
    try:
        return [_station(s) for s in await get_json(session, url, ttl=3600)]
    except Exception:
        return FALLBACK_STATIONS


# ---------------------------------------------------------------- IPTV
_ATTR = re.compile(r'([\w-]+)="([^"]*)"')


def parse_m3u(text: str) -> list[dict]:
    chans, cur = [], None
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("#EXTINF"):
            attrs = dict(_ATTR.findall(line))
            name = line.rsplit(",", 1)[-1].strip()
            cur = {"name": attrs.get("tvg-name") or name, "logo": attrs.get("tvg-logo", ""),
                   "group": (attrs.get("group-title") or "Autres").split(";")[0] or "Autres",
                   "id": attrs.get("tvg-id") or name}
        elif line and not line.startswith("#") and cur:
            cur["url"] = line
            cur["name"] = re.sub(r"\s*\((\d+p|Geo-blocked|Not 24/7)\)", "", cur["name"]).strip()
            chans.append(cur)
            cur = None
    return chans


DEMO_CHANNELS = [
    {"name": "Big Buck Bunny (démo)", "group": "Démo", "logo": "", "id": "bbb",
     "url": "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"},
    {"name": "Tears of Steel (démo)", "group": "Démo", "logo": "", "id": "tos",
     "url": "https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8"},
]


async def iptv(session, url):
    try:
        chans = parse_m3u(await get_text(session, url, ttl=3600))
    except Exception:
        chans = []
    return chans + DEMO_CHANNELS


# ---------------------------------------------------------------- podcasts
async def podcasts_top(session, country="fr", limit=30):
    url = f"https://rss.applemarketingtools.com/api/v2/{country}/podcasts/top/{limit}/podcasts.json"
    try:
        d = await get_json(session, url, ttl=6 * 3600)
        return [{"id": r["id"], "title": r["name"], "author": r.get("artistName", ""),
                 "image": r.get("artworkUrl100", "").replace("100x100", "400x400"), "feed": None}
                for r in d["feed"]["results"]]
    except Exception:
        return []


async def podcasts_search(session, q, limit=30):
    url = ("https://itunes.apple.com/search?media=podcast&country=fr&limit=%d&term=%s"
           % (limit, urllib.parse.quote(q)))
    try:
        d = await get_json(session, url, ttl=3600)
    except Exception:
        return []
    return [{"id": str(r["collectionId"]), "title": r["collectionName"], "author": r.get("artistName", ""),
             "image": r.get("artworkUrl600") or r.get("artworkUrl100"), "feed": r.get("feedUrl")}
            for r in d.get("results") or [] if r.get("feedUrl")]


async def podcast_lookup(session, pid):
    d = await get_json(session, f"https://itunes.apple.com/lookup?id={pid}", ttl=86400)
    r = (d.get("results") or [{}])[0]
    return r.get("feedUrl")


_ITUNES = "{http://www.itunes.com/dtds/podcast-1.0.dtd}"


def _strip_html(s):
    return html.unescape(re.sub(r"<[^>]+>", " ", s or "")).strip()


def _dur(s):
    if not s:
        return None
    if s.isdigit():
        return int(s)
    parts = [int(p) for p in s.split(":") if p.isdigit()]
    total = 0
    for p in parts:
        total = total * 60 + p
    return total or None


async def podcast_feed(session, url):
    text = await get_text(session, url, ttl=1800)
    root = ET.fromstring(text.encode("utf-8", "replace"))
    ch = root.find("channel")
    if ch is None:
        return {"title": "", "episodes": []}
    img = ch.find(f"{_ITUNES}image")
    image = img.get("href") if img is not None else (ch.findtext("image/url") or "")
    eps = []
    for it in ch.findall("item")[:60]:
        enc = it.find("enclosure")
        if enc is None or not enc.get("url"):
            continue
        ei = it.find(f"{_ITUNES}image")
        eps.append({"title": it.findtext("title") or "", "date": it.findtext("pubDate") or "",
                    "url": enc.get("url"), "duration": _dur(it.findtext(f"{_ITUNES}duration")),
                    "description": _strip_html(it.findtext("description"))[:500],
                    "image": ei.get("href") if ei is not None else image})
    return {"title": ch.findtext("title") or "", "author": ch.findtext(f"{_ITUNES}author") or "",
            "description": _strip_html(ch.findtext("description"))[:800], "image": image,
            "feed": url, "episodes": eps}


# ---------------------------------------------------------------- reader mode
class _Reader(HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "aside", "form",
            "button", "iframe", "template"}
    BLOCK = {"p": "p", "h1": "h1", "h2": "h2", "h3": "h3", "li": "li", "blockquote": "quote"}

    def __init__(self, base):
        super().__init__(convert_charrefs=True)
        self.base, self.skip, self.cur, self.blocks = base, 0, None, []
        self.title, self.in_title, self.meta = "", False, {}
        self.links, self.link = [], None          # liens de la page : {url, text, head, image}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "a":
            self._end_link()
            href = urllib.parse.urldefrag(urllib.parse.urljoin(self.base, (a.get("href") or "").strip()))[0]
            if not self.skip and href.startswith("http"):
                self.link = {"url": href, "text": "", "head": "", "image": None, "in_head": False}
        elif self.link and tag in ("h1", "h2", "h3", "h4"):
            self.link["in_head"] = True
        elif self.link and tag == "img" and not self.link["image"]:
            src = urllib.parse.urljoin(self.base, a.get("data-src") or a.get("src") or "")
            self.link["image"] = src if src.startswith("http") and not src.endswith(".svg") else None
        if tag in self.SKIP:
            self.skip += 1
        elif tag == "title":
            self.in_title = True
        elif tag == "meta" and a.get("content"):
            self.meta[a.get("property") or a.get("name") or ""] = a["content"]
        elif not self.skip and tag in self.BLOCK:
            self.cur = {"type": self.BLOCK[tag], "text": ""}
        elif not self.skip and tag == "img" and (a.get("src") or a.get("data-src")):
            src = urllib.parse.urljoin(self.base, a.get("data-src") or a["src"])
            if src.startswith("http") and not src.endswith(".svg"):
                self.blocks.append({"type": "img", "src": src, "alt": a.get("alt", "")})
        elif not self.skip and tag == "br" and self.cur:
            self.cur["text"] += "\n"

    def _end_link(self):
        if self.link:
            self.links.append(self.link)
            self.link = None

    def handle_endtag(self, tag):
        if tag == "a":
            self._end_link()
        elif self.link and tag in ("h1", "h2", "h3", "h4"):
            self.link["in_head"] = False
        if tag in self.SKIP:
            self.skip = max(0, self.skip - 1)
        elif tag == "title":
            self.in_title = False
        elif self.cur and self.BLOCK.get(tag) == self.cur["type"]:
            text = re.sub(r"[ \t]+", " ", self.cur["text"]).strip()
            if text and (self.cur["type"] != "p" or len(text) > 30) and len(self.blocks) < 400:
                self.blocks.append({"type": self.cur["type"], "text": text})
            self.cur = None

    def handle_data(self, data):
        if self.link and not self.skip:
            self.link["text"] += " " + data
            if self.link["in_head"]:
                self.link["head"] += " " + data
        if self.in_title:
            self.title += data
        elif self.cur is not None and not self.skip:
            self.cur["text"] += data


def _page_links(p: _Reader, page_url: str) -> tuple[list[dict], bool]:
    """Liens qui mènent à un vrai contenu (titres d'articles), sans les menus ni les doublons ; et
    la page est-elle un accueil ou une rubrique (surtout des liens, peu de texte à lire) ?"""
    host = (urllib.parse.urlsplit(page_url).hostname or "").removeprefix("www.")
    here, seen, out = urllib.parse.urldefrag(page_url)[0].rstrip("/"), {}, []
    for ln in p.links:
        text = _clean(ln["head"]) or _clean(ln["text"])
        url = ln["url"].rstrip("/")
        if url == here:
            continue
        if url in seen:                                  # vignette et titre sont souvent deux liens séparés
            known = seen[url]
            known["image"] = known["image"] or ln["image"]
            known["head"] = known["head"] or bool(ln["head"].strip())
            if len(known["title"]) < 18 <= len(text):
                known["title"] = text[:140]
            continue
        site = (urllib.parse.urlsplit(url).hostname or "").removeprefix("www.")
        seen[url] = {"url": ln["url"], "title": text[:140], "image": ln["image"], "site": site if site != host else "",
                     "head": bool(ln["head"].strip())}
        out.append(seen[url])
    out = [x for x in out if len(x["title"]) >= 18 and " " in x["title"]
           and not re.match(r"(aller|passer|retour|voir plus|voir tou\w+|skip) ", x["title"], re.I)]
    path = [x for x in urllib.parse.urlsplit(page_url).path.split("/") if x]
    text = sum(len(b["text"]) for b in p.blocks if b["type"] == "p")
    good = [x for x in out if x["image"] or x["head"]]
    long = [x for x in out if x in good or len(x["title"]) >= 32]
    portal = len(long) >= 8 and (text < 1500 or len(path) == 0 or (len(path) == 1 and len(path[0]) < 14))
    return [{k: v for k, v in x.items() if k != "head"} for x in (long[:48] if portal else good[:12])], portal


async def read_page(session, url):
    if not re.match(r"^https?://", url):
        url = "https://" + url
    async with session.get(url, headers={**UA, "Accept-Language": "fr,en"}, timeout=15) as r:
        raw = await r.read()
        final = str(r.url)
        text = raw.decode(r.charset or "utf-8", "replace")
    p = _Reader(final)
    p.feed(text)
    imgs = [b for b in p.blocks if b["type"] == "img"][:12]
    keep = [b for b in p.blocks if b["type"] != "img" or b in imgs]
    links, portal = _page_links(p, final)
    return {"url": final, "title": (p.meta.get("og:title") or p.title).strip(),
            "site": p.meta.get("og:site_name") or urllib.parse.urlparse(final).netloc,
            "image": p.meta.get("og:image"), "description": p.meta.get("og:description") or
            p.meta.get("description", ""), "blocks": keep, "links": links, "portal": portal}


# --------------------------------------------------------------------------- recherche web
SEARCH_UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
             "Accept-Language": "fr-CH,fr;q=0.9,en;q=0.6"}
TAVILY = "https://api.tavily.com/search"
_paused: dict = {}          # moteur qui a refusé une demande -> heure à partir de laquelle le solliciter à nouveau


class _Refused(Exception):
    """Le moteur limite les demandes : on le laisse tranquille un moment (jamais de contournement)."""


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()


def _result(title, url, snippet):
    host = (urllib.parse.urlsplit(url).hostname or "").removeprefix("www.")
    return {"title": _clean(title) or host, "url": url, "site": host, "snippet": _clean(snippet)[:320]}


async def _searxng(session, q: str, local) -> list[dict]:
    """Moteur installé sur la TV (SearXNG) : il interroge plusieurs moteurs et réunit leurs réponses."""
    out, per_site = [], {}
    for x in await local.search(session, q):
        if re.match(r"https?://[^/]", str(x.get("url", ""))):
            r = _result(x.get("title"), x["url"], x.get("content"))
            per_site[r["site"]] = per_site.get(r["site"], 0) + 1
            if per_site[r["site"]] <= 3:                 # un même site ne remplit pas toute la page
                out.append(r)
    return out[:25]


async def _tavily(session, q: str, key: str, limit: int = 15) -> list[dict]:
    """API de recherche Tavily, avec la clé gratuite de l'utilisateur (secours facultatif)."""
    async with session.post(TAVILY, json={"query": q, "max_results": limit}, timeout=12,
                            headers={**UA, "Authorization": f"Bearer {key}"}) as r:
        if r.status in (401, 403, 429, 432, 433):
            raise _Refused(r.status)
        r.raise_for_status()
        d = await r.json(content_type=None)
    return [_result(x.get("title"), x["url"], x.get("content")) for x in d.get("results", [])
            if str(x.get("url", "")).startswith("http")]


async def check_search_key(session, key: str) -> str:
    """Essaie la clé ; renvoie le problème à afficher, ou une chaîne vide si elle fonctionne."""
    try:
        await _tavily(session, "Thonon-les-Bains", key, 1)
    except _Refused as e:
        return "Clé refusée : vérifiez qu'elle est complète" if e.args[0] in (401, 403) else "Quota de la clé épuisé"
    except Exception:                                    # noqa: BLE001 — réseau, service en panne
        return "Service de recherche injoignable"
    _paused.pop("Tavily", None)
    _found.clear()
    return ""


async def _duckduckgo(session, q: str) -> list[dict]:
    async with session.get("https://html.duckduckgo.com/html/", params={"q": q, "kl": "ch-fr"},
                           headers=SEARCH_UA, timeout=8) as r:
        if r.status != 200:                              # 202 : vérification « êtes-vous un robot »
            raise _Refused(r.status)
        page = await r.text()
    out = []
    for block in re.split(r'<div class="result results_links', page)[1:]:
        a = re.search(r'class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>', block, re.S)
        if not a:
            continue
        href = html.unescape(a.group(1))
        if "uddg=" in href:
            href = urllib.parse.parse_qs(urllib.parse.urlsplit(href).query).get("uddg", [""])[0]
        if not href.startswith("http") or "duckduckgo.com/y.js" in href:      # publicités
            continue
        sn = re.search(r'class="result__snippet"[^>]*>(.*?)</a>', block, re.S)
        out.append(_result(a.group(2), href, sn.group(1) if sn else ""))
    return out[:20]


async def _wikipedia(session, q: str) -> list[dict]:
    async with session.get("https://fr.wikipedia.org/w/api.php", params={
            "action": "query", "generator": "search", "gsrsearch": q, "gsrlimit": 8, "prop": "pageimages|extracts",
            "exintro": 1, "explaintext": 1, "exchars": 420, "exlimit": "max", "piprop": "thumbnail",
            "pithumbsize": 500, "format": "json"}, headers=UA, timeout=8) as r:
        r.raise_for_status()
        d = await r.json()
    pages = sorted(d.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 99))
    return [{**_result(p["title"], "https://fr.wikipedia.org/wiki/" + urllib.parse.quote(p["title"].replace(" ", "_")), ""),
             "snippet": _clean(p.get("extract")), "image": (p.get("thumbnail") or {}).get("source")} for p in pages]


def _words(s: str) -> set[str]:
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return {w for w in re.findall(r"\w+", s) if len(w) > 2 and w not in ("les", "des", "une", "aux", "sur", "the")}


def _about(q: str, wiki: list[dict]) -> dict | None:
    """Article Wikipédia qui parle vraiment du sujet (mêmes mots dans le titre et la recherche), pour l'encadré."""
    asked = _words(q)
    for p in wiki[:3]:
        title = _words(re.sub(r"\(.*?\)", "", p["title"]))
        if asked and title and p["snippet"] and (asked <= title or title <= asked):
            return p
    return None


_found: dict = {}


async def web_search(session, q: str, key: str = "", local=None) -> dict:
    """Résultats affichés par l'interface de Chablais OS (jamais la page d'un moteur).

    `limited` : aucun moteur n'a répondu, il ne reste que les articles de Wikipédia ;
    `installing` : parce que le moteur de la TV est en cours d'installation."""
    q = (q or "").strip()[:200]
    if not q:
        return {"query": q, "results": [], "engine": "", "about": None, "limited": False, "installing": False}
    hit = _found.get(q.lower())
    if hit and time.time() - hit[0] < 900:
        return hit[1]

    async def web():
        engines = []
        if local and local.available:
            engines.append(("SearXNG", lambda: _searxng(session, q, local)))
        if key:
            engines.append(("Tavily", lambda: _tavily(session, q, key)))
        if not (local and local.available):              # SearXNG interroge déjà DuckDuckGo
            engines.append(("DuckDuckGo", lambda: _duckduckgo(session, q)))
        for name, ask in engines:
            if time.time() < _paused.get(name, 0):
                continue
            try:
                res = await ask()
            except _Refused:
                _paused[name] = time.time() + 900
                continue
            except Exception:                            # noqa: BLE001 — réseau, page inattendue
                continue
            if res or name == "SearXNG":                 # SearXNG a répondu : il n'y a vraiment rien
                return res, name
        return [], ""

    async def wikipedia():
        try:
            return await _wikipedia(session, q)
        except Exception:                                # noqa: BLE001
            return []

    (results, engine), wiki = await asyncio.gather(web(), wikipedia())
    about = _about(q, wiki)
    out = {"query": q, "results": results or [p for p in wiki if p is not about],
           "engine": engine or ("Wikipédia" if wiki else ""), "about": about, "limited": not engine,
           "installing": bool(local and local.installing and not engine)}
    if results:
        if len(_found) > 100:
            _found.clear()
        _found[q.lower()] = (time.time(), out)
    return out


# --------------------------------------------------------------------------- sport et actualités
SPORT_LEAGUES = [("sui.1", "Super League"), ("uefa.champions", "Ligue des champions"),
                 ("fra.1", "Ligue 1"), ("por.1", "Liga Portugal"), ("eng.1", "Premier League")]
_cache: dict = {}


async def _cached(key, ttl, make):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    val = await make()
    _cache[key] = (time.time(), val)
    return val


async def sports(session) -> dict:
    """Derniers résultats et matchs en cours (football), via l'API publique d'ESPN."""
    import datetime as dt

    sem = asyncio.Semaphore(8)

    async def day(code, d):
        # l'API refuse désormais les plages de dates : une requête par jour
        url = f"https://site.api.espn.com/apis/site/v2/sports/soccer/{code}/scoreboard"
        async with sem:
            try:
                async with session.get(url, params={"dates": f"{d:%Y%m%d}"}, headers=UA, timeout=12) as r:
                    return (await r.json(content_type=None)).get("events", []) if r.status == 200 else []
            except Exception:
                return []

    async def league(code, name):
        today = dt.date.today()
        days = await asyncio.gather(*(day(code, today + dt.timedelta(days=k)) for k in range(-7, 2)))
        out = []
        for e in (ev for evs in days for ev in evs):
            comp = (e.get("competitions") or [{}])[0]
            teams = {c.get("homeAway"): c for c in comp.get("competitors", [])}
            home, away = teams.get("home"), teams.get("away")
            if not home or not away:
                continue
            st = (e.get("status") or {}).get("type") or {}
            out.append({"date": e.get("date"), "state": st.get("state"), "detail": st.get("shortDetail") or "",
                        "home": home["team"].get("shortDisplayName"), "away": away["team"].get("shortDisplayName"),
                        "home_logo": home["team"].get("logo"), "away_logo": away["team"].get("logo"),
                        "hs": home.get("score"), "as": away.get("score")})
        live = [m for m in out if m["state"] == "in"]
        done = sorted((m for m in out if m["state"] == "post"), key=lambda m: m["date"] or "", reverse=True)
        nxt = sorted((m for m in out if m["state"] == "pre"), key=lambda m: m["date"] or "")
        return {"id": code, "name": name, "live": live, "results": done[:6], "next": nxt[:3]}

    async def make():
        res = await asyncio.gather(*(league(c, n) for c, n in SPORT_LEAGUES))
        return {"leagues": [x for x in res if x and (x["live"] or x["results"] or x["next"])]}

    return await _cached("sports", 600, make)


NEWS_20MIN_SECTIONS = {"", "suisse", "monde", "economie", "sports", "hi-tech", "sante", "lifestyle", "faits-divers"}


async def news_20min(session, section: str = "", limit: int = 12) -> dict:
    """Dernières actualités de 20 Minutes (édition romande), flux RSS public par rubrique."""
    if section not in NEWS_20MIN_SECTIONS:
        raise ValueError("Rubrique inconnue")

    async def make():
        async with session.get(f"https://partner-feeds.20min.ch/rss/20minutes/{section}".rstrip("/"), headers=UA, timeout=12) as r:
            root = ET.fromstring(await r.read())
        items = []
        for it in root.iter("item"):
            enc = it.find("enclosure")
            items.append({"title": _clean(it.findtext("title")), "url": (it.findtext("link") or "").strip(),
                          "summary": _clean(it.findtext("description"))[:220],
                          "image": enc.get("url") if enc is not None and (enc.get("type") or "").startswith("image") else None,
                          "date": it.findtext("pubDate")})
            if len(items) >= 60:
                break
        return {"items": items}

    data = await _cached(f"20min:{section}", 600, make)
    return {"items": data["items"][:max(1, min(limit, 60))]}
