"""Generates demo media (procedural landscape PNGs + short WAV melodies) so the
Photos / Music / Files apps have something to show in development mode."""
from __future__ import annotations

import math
import random
import struct
import wave
import zlib
from pathlib import Path


def _png(path: Path, w: int, h: int, pixel):
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            rows.extend(pixel(x, y))
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    data = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes(rows), 6)) + chunk(b"IEND", b""))
    path.write_bytes(data)


def _mix(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


SCENES = [
    ("Lac Léman au crépuscule", (255, 170, 110), (255, 228, 190), (60, 110, 120), (34, 70, 80)),
    ("Dents du Midi", (150, 200, 255), (225, 240, 255), (70, 130, 90), (40, 90, 60)),
    ("Forêt d'Abondance", (190, 230, 200), (240, 250, 235), (40, 120, 70), (20, 70, 40)),
    ("Coucher sur Yvoire", (255, 140, 80), (255, 205, 150), (120, 80, 90), (70, 40, 60)),
    ("Matin à Morzine", (180, 215, 255), (255, 240, 220), (90, 150, 110), (60, 100, 80)),
    ("Plateau de Gavot", (210, 235, 180), (250, 250, 225), (110, 160, 60), (70, 120, 40)),
]


def make_photo(path: Path, scene, seed: int, w=640, h=400):
    _, sky_top, sky_bot, near, far = scene
    rnd = random.Random(seed)
    ridges = []
    for layer in range(3):
        base = h * (0.45 + layer * 0.14)
        amp = h * (0.16 - layer * 0.04)
        f1, f2, p = rnd.uniform(1.5, 3.5), rnd.uniform(5, 9), rnd.uniform(0, 6)
        ridges.append([base - amp * (0.6 * math.sin(x / w * f1 * math.pi + p)
                                     + 0.3 * math.sin(x / w * f2 * math.pi + p * 2)) for x in range(w)])
    sun = (rnd.uniform(0.2, 0.8) * w, h * rnd.uniform(0.18, 0.32))

    def pixel(x, y):
        c = _mix(sky_top, sky_bot, y / h)
        d = math.hypot(x - sun[0], y - sun[1])
        if d < 34:
            c = _mix(c, (255, 250, 230), 0.9)
        elif d < 90:
            c = _mix(c, (255, 245, 220), 0.35 * (1 - (d - 34) / 56))
        for i, ridge in enumerate(ridges):
            if y > ridge[x]:
                c = _mix(far, near, i / 2)
                c = _mix(c, sky_bot, 0.35 - i * 0.15)
        return bytes(c)
    _png(path, w, h, pixel)


def make_track(path: Path, notes, bpm=112):
    rate = 22050
    beat = 60 / bpm
    frames = bytearray()
    for i, n in enumerate(notes * 4):
        freq = 440 * 2 ** ((n - 69) / 12) if n else 0
        length = int(rate * beat / 2)
        for t in range(length):
            env = min(1, t / 300) * math.exp(-3 * t / length)
            s = 0.0
            if freq:
                s = (math.sin(2 * math.pi * freq * t / rate) * 0.6
                     + math.sin(4 * math.pi * freq * t / rate) * 0.2) * env
            bass = math.sin(2 * math.pi * (110 if (i // 8) % 2 == 0 else 98) * t / rate) * 0.15
            frames.extend(struct.pack("<h", int(max(-1, min(1, s + bass)) * 20000)))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(frames))


TRACKS = [
    ("Les Nuits Vertes - Aurore sur le Léman", [72, 76, 79, 76, 74, 77, 81, 77, 72, 0, 79, 76, 74, 72, 71, 0]),
    ("Les Nuits Vertes - Orange Mécanique douce", [67, 71, 74, 79, 78, 74, 71, 74, 69, 72, 76, 81, 79, 76, 72, 0]),
    ("Chablais Orchestra - Valse d'Abondance", [60, 64, 67, 64, 65, 69, 72, 69, 67, 71, 74, 71, 72, 0, 60, 0]),
    ("Chablais Orchestra - Petit matin", [76, 74, 72, 74, 76, 76, 76, 0, 74, 74, 74, 0, 76, 79, 79, 0]),
]


def ensure(root: Path):
    photos, music, videos = root / "Images", root / "Musique", root / "Vidéos"
    for d in (photos, music, videos, root / "Documents"):
        d.mkdir(parents=True, exist_ok=True)
    if not any(photos.iterdir()):
        for i, scene in enumerate(SCENES):
            folder = photos / ("Été 2026" if i % 2 else "Montagne")
            folder.mkdir(exist_ok=True)
            make_photo(folder / f"{scene[0]}.png", scene, i * 7 + 3)
    if not any(music.iterdir()):
        for name, notes in TRACKS:
            album = music / name.split(" - ")[0]
            album.mkdir(exist_ok=True)
            make_track(album / f"{name}.wav", notes)
    readme = root / "Documents" / "Lisez-moi.txt"
    if not readme.exists():
        readme.write_text("Médias de démonstration générés par Chablais OS (mode dev).\n"
                          "Déposez vos vidéos dans « Vidéos » pour les voir dans l'app Vidéos.\n", "utf-8")
