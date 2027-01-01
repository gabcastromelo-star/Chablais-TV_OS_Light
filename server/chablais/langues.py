"""Langues de l'interface : anglais livré avec le système, les autres téléchargées.

Le français est la langue des sources : la clé d'une traduction est le texte français.
Anglais : shell/langues/en.json (livré). Autres : langues/<code>.json du dépôt, récupérés sur le
site puis, à défaut, sur GitHub, et gardés dans le dossier de données (utilisables hors ligne).
En mode dev, ils sont lus dans le dépôt.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import time
from pathlib import Path

import aiohttp

log = logging.getLogger("chablais")

CODES = ("fr", "en", "de", "it", "es", "pt", "nl", "zh")
BUILTIN = ("fr", "en")             # toujours disponibles, jamais téléchargées
SOURCES = ("https://tv-os-light.chablais-air.win/code/raw/langues/{}.json",
           "https://raw.githubusercontent.com/gabcastromelo-star/Chablais-TV_OS_Light/main/langues/{}.json")
LIMIT = 1024 * 1024
MAX_AGE = 7 * 86400                # rafraîchissement d'une langue déjà là
_NAMES = re.compile(r"\{(\w+)\}")


def N_(text: str) -> str:
    """Marque un texte affiché sur la TV ou le téléphone : l'interface le traduit à l'affichage."""
    return text


def clean(raw: bytes) -> dict:
    """Fichier de langue vérifié : un objet texte → texte, sans les entrées aux repères différents."""
    if len(raw) > LIMIT:
        raise ValueError("fichier trop gros")
    data = json.loads(raw.decode("utf-8-sig"))
    if not isinstance(data, dict) or not all(isinstance(v, str) for v in data.values()):
        raise ValueError("ce n'est pas un fichier de langue")
    good = {k: v for k, v in data.items() if v and set(_NAMES.findall(k)) == set(_NAMES.findall(v))}
    if not good:
        raise ValueError("aucune traduction utilisable")
    return good


class Languages:
    def __init__(self, data_dir: Path, shell_dir: Path, repo_dir: Path, dev: bool, version: str, on_ready=None):
        self.dir = data_dir / "langues"
        self.shipped = shell_dir / "langues" / "en.json"
        self.version = version
        self.on_ready = on_ready        # coroutine(code) : une langue qui manquait vient d'arriver
        self.sources = list(SOURCES)
        self.local = None
        if dev:
            # pour les essais : CHABLAIS_LANG_SOURCES="http://…/{}.json,http://…/{}.json"
            if env := os.environ.get("CHABLAIS_LANG_SOURCES"):
                self.sources = env.split(",")
            else:
                self.local = repo_dir / "langues"
        self.wake = asyncio.Event()
        self._lock = asyncio.Lock()

    def path(self, code: str) -> Path:
        return self.dir / f"{code}.json"

    @staticmethod
    def _read(path: Path) -> dict | None:
        try:
            return clean(path.read_bytes())
        except (OSError, ValueError):
            return None

    def pack(self, code: str) -> dict | None:
        if code not in CODES or code in BUILTIN:
            return None
        return (self._read(self.local / f"{code}.json") if self.local else None) or self._read(self.path(code))

    def has(self, code: str) -> bool:
        return code in BUILTIN or self.pack(code) is not None

    def bundle(self, code: str) -> dict:
        """Ce qu'il faut à l'interface : la langue choisie, complétée par l'anglais."""
        code = code if code in CODES else "fr"
        if code == "fr":
            return {"lang": code, "shown": "fr", "ready": True, "dict": {}}
        words = self._read(self.shipped) or {}
        pack = self.pack(code)
        words.update(pack or {})
        ready = code == "en" or pack is not None
        return {"lang": code, "shown": code if ready else "en", "ready": ready, "dict": words}

    # ------------------------------------------------------------ téléchargement
    async def _get(self, http, url: str) -> dict:
        timeout = aiohttp.ClientTimeout(total=25)
        async with http.get(url, timeout=timeout, headers={"User-Agent": f"ChablaisOS/{self.version}"}) as r:
            # page de vérification Cloudflare, erreur… : la source suivante
            if r.status != 200 or r.headers.get("cf-mitigated"):
                raise ValueError(f"réponse {r.status}")
            raw = bytearray()
            async for chunk in r.content.iter_chunked(65536):
                raw += chunk
                if len(raw) > LIMIT:
                    raise ValueError("fichier trop gros")
        return clean(bytes(raw))

    async def download(self, http, code: str) -> bool:
        """Récupère la langue ; en cas d'échec, la copie déjà là reste intacte."""
        if code not in CODES:
            return False
        if code in BUILTIN:
            return True
        async with self._lock:
            data = None
            if self.local:
                data = self._read(self.local / f"{code}.json")
            else:
                for source in self.sources:
                    url = source.format(code)
                    try:
                        data = await self._get(http, url)
                        break
                    except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError) as exc:
                        log.warning("langue %s : %s : %s", code, url, exc)
            if data is None:
                return False
            try:
                self.dir.mkdir(parents=True, exist_ok=True)
                tmp = self.path(code).with_suffix(".part")
                tmp.write_text(json.dumps(data, ensure_ascii=False), "utf-8")
                os.replace(tmp, self.path(code))
                (self.dir / f"{code}.version").write_text(self.version, "utf-8")
            except OSError as exc:
                log.warning("langue %s non enregistrée : %s", code, exc)
                return False
            return True

    def stale(self, code: str) -> bool:
        if code not in CODES or code in BUILTIN:
            return False
        try:
            if time.time() - self.path(code).stat().st_mtime > MAX_AGE:
                return True
            return (self.dir / f"{code}.version").read_text("utf-8") != self.version
        except OSError:
            return True

    async def keep_fresh(self, current, http):
        """Tâche de fond : la langue choisie est téléchargée dès que possible, puis rafraîchie."""
        retry = 30
        while True:
            self.wake.clear()
            code, wait = current(), 6 * 3600
            if self.stale(code):
                missing = self.pack(code) is None
                if await self.download(http(), code):
                    retry = 30
                    if missing and self.on_ready:
                        await self.on_ready(code)
                else:               # pas encore de réseau, site en panne…
                    wait, retry = retry, min(retry * 2, 3600)
            try:
                await asyncio.wait_for(self.wake.wait(), wait)
                retry = 30
            except asyncio.TimeoutError:
                pass

    def adopt(self, old_data: Path) -> str | None:
        """Mise à jour complète sans clé : la session temporaire reprend la langue du système installé."""
        try:
            code = json.loads((old_data / "settings.json").read_text("utf-8")).get("language")
        except (OSError, ValueError, AttributeError):
            return None
        if code not in CODES:
            return None
        data = self._read(old_data / "langues" / f"{code}.json")
        if data:
            try:
                self.dir.mkdir(parents=True, exist_ok=True)
                self.path(code).write_text(json.dumps(data, ensure_ascii=False), "utf-8")
            except OSError:
                pass
        return code
