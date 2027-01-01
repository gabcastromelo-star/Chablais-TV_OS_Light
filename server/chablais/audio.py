"""Son : sorties, équilibre gauche-droite et haut-parleurs, via PipeWire (pactl).

PipeWire règle le volume de chaque canal séparément. Pour chaque sortie, on retient l'équilibre et les
haut-parleurs coupés ; le volume général (télécommande, clavier) est réparti entre les canaux d'après
ces réglages, pour qu'un changement de volume ne rallume jamais un haut-parleur coupé.
Sans pactl, il ne reste que le volume général (wpctl ou ALSA, dans system.py). En mode dev, simulé.
"""
from __future__ import annotations

import asyncio
import json
import shutil

from .system import run
from .langues import N_

FULL = 65536                    # 100 % pour PulseAudio / PipeWire
CHANNELS = {
    "front-left": N_("Gauche"), "front-right": N_("Droite"), "mono": "Haut-parleur unique",
    "front-center": N_("Centre"), "lfe": N_("Caisson de basses"),
    "rear-left": N_("Arrière gauche"), "rear-right": N_("Arrière droite"), "rear-center": N_("Arrière centre"),
    "side-left": N_("Côté gauche"), "side-right": N_("Côté droite"),
}
TYPES = {"speaker": "Haut-parleurs", "headphones": N_("Casque"), "headset": N_("Casque"), "hdmi": N_("HDMI (TV ou écran)"),
         "spdif": N_("Sortie numérique"), "line": N_("Sortie ligne"), "usb": "Audio USB", "bluetooth": "Bluetooth",
         "analog": N_("Sortie analogique")}


def side(ch: str) -> int:
    return -1 if ch.endswith("left") else 1 if ch.endswith("right") else 0


def gains(channels: list[str], tune: dict) -> list[float]:
    """Part du volume général pour chaque canal : l'équilibre baisse le côté opposé, un canal coupé vaut 0."""
    b, off = tune.get("balance", 0), tune.get("off", [])
    g = [0.0 if c in off else 1 - max(0, -b * side(c)) / 100 for c in channels]
    # équilibre poussé à fond vers un haut-parleur coupé : jamais de silence complet
    return g if any(g) else [0.0 if c in off else 1.0 for c in channels]


def port_name(key: str, port: dict) -> str:
    kind = str(port.get("type", "")).lower()
    for where in (kind, key.lower()):
        for k, label in TYPES.items():
            if k in where:
                return label
    return port.get("description") or key


def pick_profile(names: list[str], profiles: dict, active: str) -> str | None:
    """Profil de carte à activer pour atteindre une sortie : stéréo de préférence, micro gardé si possible."""
    usable = [n for n in names if n in profiles and n != "pro-audio" and profiles[n].get("available", True)]
    has_input = "input:" in active
    return max(usable, key=lambda n: ("stereo" in n, ("input:" in n) == has_input, profiles[n].get("priority", 0)),
               default=None)


class Audio:
    def __init__(self, system, cfg):
        self.system = system
        self.cfg = cfg
        self.lock = asyncio.Lock()
        self.mock = system.mock
        self.mock_out = "dev|speaker"

    @property
    def full(self) -> bool:
        return self.mock or shutil.which("pactl") is not None

    # ------------------------------------------------------------ PipeWire
    async def _pactl(self, *args: str) -> tuple[int, str]:
        # langue neutre : les nombres du JSON dépendent sinon de la langue du système
        return await run("pactl", *args, timeout=6, env={"LC_ALL": "C.UTF-8"})

    async def _json(self, what: str) -> list:
        code, out = await self._pactl("-f", "json", "list", what)
        try:
            return json.loads(out) if code == 0 else []
        except ValueError:
            return []

    async def _sink(self) -> dict | None:
        """Sortie par défaut ; None si aucune carte son."""
        (_, name), sinks = await asyncio.gather(self._pactl("get-default-sink"), self._json("sinks"))
        name = name.strip()
        found = next((s for s in sinks if s.get("name") == name), None) or next(iter(sinks), None)
        return None if not found or found["name"] == "auto_null" else found

    @staticmethod
    def _key(sink: dict) -> str:
        return f"{sink.get('properties', {}).get('device.name') or sink['name']}|{sink.get('active_port') or ''}"

    @staticmethod
    def _channels(sink: dict) -> list[str]:
        return [c.strip() for c in str(sink.get("channel_map", "")).split(",") if c.strip()]

    def _tune(self, key: str) -> dict:
        return self.cfg.data.get("audio", {}).get(key, {})

    def _volume(self, sink: dict) -> dict:
        chans = self._channels(sink)
        vol = sink.get("volume", {})
        # volume général : celui du canal le moins réduit par les réglages
        g, c = max(((g, c) for g, c in zip(gains(chans, self._tune(self._key(sink))), chans)), default=(1, ""))
        raw = vol.get(c, {}).get("value", 0)
        return {"level": min(100, round(raw / FULL / (g or 1) * 100)), "muted": bool(sink.get("mute"))}

    async def _apply(self, sink: dict, level: int):
        g = gains(self._channels(sink), self._tune(self._key(sink)))
        if g:
            await self._pactl("set-sink-volume", sink["name"], *(str(round(level / 100 * x * FULL)) for x in g))

    # ------------------------------------------------------------ volume général
    async def get_volume(self) -> dict:
        if self.mock or not self.full:
            return await self.system.get_volume()
        sink = await self._sink()
        return self._volume(sink) if sink else {"level": 0, "muted": False}

    async def set_volume(self, level=None, delta=None, mute=None) -> dict:
        if self.mock or not self.full:
            return await self.system.set_volume(level, delta, mute)
        async with self.lock:
            sink = await self._sink()
            if not sink:
                return {"level": 0, "muted": False}
            cur = self._volume(sink)
            if delta is not None:
                level = cur["level"] + int(delta)
            if level is not None:
                cur["level"] = max(0, min(100, int(level)))
                await self._apply(sink, cur["level"])
                if cur["muted"] and mute is None:
                    mute = False
            if mute is not None:
                cur["muted"] = bool(mute)
                await self._pactl("set-sink-mute", sink["name"], "1" if mute else "0")
            return cur

    # ------------------------------------------------------------ réglages
    async def _outputs(self, sink: dict | None) -> list[dict]:
        cur = self._key(sink) if sink else ""
        out = []
        for card in await self._json("cards"):
            props = card.get("properties", {})
            desc = props.get("device.description") or props.get("alsa.card_name") or card["name"]
            for key, port in (card.get("ports") or {}).items():
                profs = port.get("profiles") or []
                if not any(p.startswith(("output:", "a2dp", "headset")) for p in profs) or "input" in key:
                    continue
                oid = f"{card['name']}|{key}"
                out.append({"id": oid, "name": port_name(key, port), "sub": desc, "current": oid == cur,
                            "plugged": port.get("availability") != "not available"})
        # sortie sans carte (réseau, virtuelle) : au moins celle en cours reste visible
        if sink and not any(o["current"] for o in out):
            out.insert(0, {"id": cur, "name": sink.get("description") or sink["name"], "sub": "", "current": True,
                           "plugged": True})
        return out

    async def info(self) -> dict:
        if not self.full:
            return {"available": False, "volume": await self.get_volume()}
        if self.mock:
            key, chans, vol = self.mock_out, ["front-left", "front-right"], await self.system.get_volume()
            outs = [{"id": f"dev|{k}", "name": TYPES[k], "sub": N_("Audio interne (simulation)"), "current": key == f"dev|{k}",
                     "plugged": k != "headphones"} for k in ("speaker", "headphones", "hdmi")]
        else:
            sink = await self._sink()
            if not sink:
                return {"available": True, "outputs": await self._outputs(None), "channels": [], "balance": 0,
                        "stereo": False, "volume": {"level": 0, "muted": False}}
            key, chans, vol, outs = self._key(sink), self._channels(sink), self._volume(sink), await self._outputs(sink)
        tune = self._tune(key)
        return {"available": True, "outputs": outs, "volume": vol, "balance": tune.get("balance", 0),
                "stereo": {side(c) for c in chans} >= {-1, 1},
                "channels": [{"id": c, "name": CHANNELS.get(c, c), "side": side(c), "on": c not in tune.get("off", [])}
                             for c in chans]}

    async def set(self, b: dict) -> dict:
        """balance (−100 à 100), channel + on (couper ou rallumer un haut-parleur), output (changer de sortie)."""
        if not self.full:
            return {"ok": False, "message": N_("Réglages du son indisponibles")}
        async with self.lock:
            if b.get("output"):
                err = await self._select(str(b["output"]))
                if err:
                    return {"ok": False, "message": err}
            if "balance" in b or "channel" in b:
                sink = None if self.mock else await self._sink()
                if not self.mock and not sink:
                    return {"ok": False, "message": N_("Aucune sortie audio")}
                key = self.mock_out if self.mock else self._key(sink)
                chans = ["front-left", "front-right"] if self.mock else self._channels(sink)
                level = None if self.mock else self._volume(sink)["level"]      # avant de changer la répartition
                tune = {"balance": self._tune(key).get("balance", 0), "off": list(self._tune(key).get("off", []))}
                if "balance" in b:
                    tune["balance"] = max(-100, min(100, int(b["balance"])))
                if b.get("channel") in chans:
                    tune["off"] = [c for c in tune["off"] if c != b["channel"]] + ([] if b.get("on") else [b["channel"]])
                    if all(c in tune["off"] for c in chans):
                        return {"ok": False, "message": N_("Il faut garder au moins un haut-parleur. Utilisez Muet pour tout couper.")}
                self.cfg.update({"audio": {key: tune}})
                if sink:
                    await self._apply(sink, level)
        return {"ok": True, **await self.info()}

    async def _select(self, oid: str) -> str | None:
        """Change de sortie ; renvoie un message en cas d'échec."""
        if self.mock:
            self.mock_out = oid
            return None
        card_name, _, port = oid.partition("|")
        card = next((c for c in await self._json("cards") if c["name"] == card_name), None)
        info = ((card or {}).get("ports") or {}).get(port)
        if not info:
            return N_("Cette sortie n'est plus branchée")
        active = card.get("active_profile") or ""
        if active not in (info.get("profiles") or []):
            prof = pick_profile(info.get("profiles") or [], card.get("profiles") or {}, active)
            if not prof or (await self._pactl("set-card-profile", card_name, prof))[0]:
                return N_("Impossible d'activer cette sortie")
        # la sortie met un instant à apparaître après un changement de profil
        for _ in range(20):
            sink = next((s for s in await self._json("sinks")
                         if s.get("properties", {}).get("device.name") == card_name
                         and any(p.get("name") == port for p in s.get("ports") or [])), None)
            if sink:
                break
            await asyncio.sleep(0.15)
        else:
            return N_("Cette sortie ne répond pas")
        await self._pactl("set-sink-port", sink["name"], port)
        if (await self._pactl("set-default-sink", sink["name"]))[0]:
            return N_("Impossible d'utiliser cette sortie")
        return None

    async def restore(self):
        """Au démarrage : réapplique l'équilibre et les haut-parleurs coupés (PipeWire peut tarder)."""
        for _ in range(20):
            v = await self.get_volume()
            if self.mock or not self.full or await self._sink():
                break
            await asyncio.sleep(1)
        else:
            return v
        return v if self.mock or not self.full else await self.set_volume(level=v["level"], mute=v["muted"])
