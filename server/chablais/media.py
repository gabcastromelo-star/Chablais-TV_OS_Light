"""Local media library and sandboxed file browser."""
from __future__ import annotations

import mimetypes
import os
import time
from pathlib import Path
from .langues import N_

try:
    import mutagen  # type: ignore
except ImportError:  # pragma: no cover
    mutagen = None

VIDEO = {".mp4", ".mkv", ".webm", ".avi", ".mov", ".m4v", ".ts", ".mpg", ".mpeg", ".wmv"}
AUDIO = {".mp3", ".flac", ".ogg", ".opus", ".m4a", ".aac", ".wav", ".wma"}
IMAGE = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg", ".avif"}


def kind_of(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in VIDEO:
        return "video"
    if ext in AUDIO:
        return "audio"
    if ext in IMAGE:
        return "image"
    return "dir" if path.is_dir() else "file"


class Media:
    def __init__(self, roots: dict[str, list[Path]], browse_roots: list[tuple[str, Path]]):
        self.roots = roots                    # kind -> list of directories
        self.browse_roots = browse_roots      # (label, path) shown in Files
        self._lib_cache: dict = {}
        self._tag_cache: dict = {}

    # -------------------------------------------------------------- sandbox
    def resolve(self, raw: str) -> Path | None:
        try:
            p = Path(raw).resolve()
        except (OSError, ValueError):
            return None
        for _, root in self.browse_roots:
            try:
                p.relative_to(root.resolve())
                return p
            except ValueError:
                continue
        return None

    def list_roots(self):
        out = []
        for label, path in self.browse_roots:
            if path.exists():
                out.append({"name": label, "path": str(path), "kind": "root"})
        return out

    def list_dir(self, raw: str):
        p = self.resolve(raw)
        if not p or not p.is_dir():
            return None
        items = []
        try:
            for entry in os.scandir(p):
                if entry.name.startswith("."):
                    continue
                ep = Path(entry.path)
                try:
                    st = entry.stat()
                except OSError:
                    continue
                items.append({"name": entry.name, "path": str(ep), "kind": kind_of(ep),
                              "size": st.st_size if entry.is_file() else None,
                              "mtime": st.st_mtime})
        except OSError:
            return None
        items.sort(key=lambda i: (i["kind"] != "dir", i["name"].lower()))
        parent = str(p.parent) if self.resolve(str(p.parent)) and p.parent != p else None
        if any(p == r.resolve() for _, r in self.browse_roots):
            parent = None
        return {"path": str(p), "name": p.name, "parent": parent, "items": items}

    # -------------------------------------------------------------- library
    def library(self, kind: str):
        exts = {"videos": VIDEO, "music": AUDIO, "photos": IMAGE}[kind]
        hit = self._lib_cache.get(kind)
        if hit and time.time() - hit[0] < 30:
            return hit[1]
        items = []
        for root in self.roots.get(kind, []):
            if not root.exists():
                continue
            for dirpath, dirs, files in os.walk(root):
                dirs[:] = [d for d in dirs if not d.startswith(".")]
                for name in files:
                    path = Path(dirpath) / name
                    if path.suffix.lower() not in exts:
                        continue
                    try:
                        st = path.stat()
                    except OSError:
                        continue
                    item = {"name": path.stem, "path": str(path), "size": st.st_size,
                            "mtime": st.st_mtime, "folder": Path(dirpath).name}
                    if kind == "music":
                        item.update(self.tags(path))
                    items.append(item)
                if len(items) > 5000:
                    break
        items.sort(key=lambda i: -i["mtime"] if kind != "music" else 0)
        if kind == "music":
            items.sort(key=lambda i: (i.get("artist", "").lower(), i.get("album", "").lower(),
                                      i.get("track") or 0, i["title"].lower()))
        self._lib_cache[kind] = (time.time(), items)
        return items

    def tags(self, path: Path) -> dict:
        key = (str(path), path.stat().st_mtime)
        if key in self._tag_cache:
            return self._tag_cache[key]
        stem = path.stem
        artist, title = ("", stem)
        if " - " in stem:
            artist, title = stem.split(" - ", 1)
        res = {"title": title, "artist": artist or N_("Artiste inconnu"), "album": path.parent.name,
               "duration": None, "track": None, "has_cover": False}
        if mutagen:
            try:
                f = mutagen.File(path, easy=True)
                if f is not None:
                    g = lambda k: (f.get(k) or [""])[0]
                    res["title"] = g("title") or res["title"]
                    res["artist"] = g("artist") or res["artist"]
                    res["album"] = g("album") or res["album"]
                    tn = g("tracknumber").split("/")[0]
                    res["track"] = int(tn) if tn.isdigit() else None
                    res["duration"] = round(f.info.length) if getattr(f, "info", None) else None
                full = mutagen.File(path)
                if full is not None and full.tags is not None:
                    res["has_cover"] = any(k.startswith("APIC") or k == "covr" for k in full.tags.keys()) \
                        or bool(getattr(full, "pictures", None))
            except Exception:
                pass
        self._tag_cache[key] = res
        return res

    def cover(self, raw: str):
        p = self.resolve(raw)
        if not p or not mutagen:
            return None
        try:
            f = mutagen.File(p)
            if getattr(f, "pictures", None):
                pic = f.pictures[0]
                return pic.data, pic.mime
            for k, v in (f.tags or {}).items():
                if k.startswith("APIC"):
                    return v.data, v.mime
                if k == "covr" and v:
                    return bytes(v[0]), "image/jpeg"
        except Exception:
            return None
        return None

    @staticmethod
    def mime(path: Path) -> str:
        return mimetypes.guess_type(path.name)[0] or "application/octet-stream"
