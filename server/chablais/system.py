"""System control: volume, network, display, power, hardware info.

`LinuxSystem` drives the real machine (ALSA/PipeWire, NetworkManager, xrandr,
systemd).  `MockSystem` simulates everything for development on Windows/macOS.
"""
from __future__ import annotations

import asyncio
import os
import platform
import random
import re
import shutil
import socket
import time
from pathlib import Path
from .langues import N_


def lan_ip() -> str:
    """Best-effort LAN address (no packet is actually sent)."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


async def run(*cmd: str, timeout: float = 15, env: dict | None = None) -> tuple[int, str]:
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
            env={**os.environ, **(env or {})})
        out, _ = await asyncio.wait_for(proc.communicate(), timeout)
        return proc.returncode or 0, out.decode("utf-8", "replace")
    except (FileNotFoundError, asyncio.TimeoutError) as exc:
        return 127, str(exc)


async def nmcli(*args: str, timeout: float = 15) -> tuple[int, str]:
    """Réponses en anglais : elles sont relues par le programme."""
    return await run("nmcli", *args, timeout=timeout, env={"LC_ALL": "C.UTF-8"})


# clavier physique : disposition et variante de X
KEYBOARDS = {"ch-fr-mac": ("ch", "fr_mac"), "ch-fr": ("ch", "fr"), "ch-de": ("ch", ""), "fr-mac": ("fr", "mac"),
             "fr": ("fr", ""), "de": ("de", ""), "pt": ("pt", ""), "es": ("es", ""), "it": ("it", ""),
             "gb": ("gb", ""), "us": ("us", "")}
# touche maintenue : délai avant la répétition (ms), puis répétitions par seconde
KEY_REPEAT = {"fast": ("250", "40"), "normal": ("500", "30"), "slow": ("900", "12")}


GPU_VENDORS = {"0x1002": "AMD/ATI", "0x10de": "NVIDIA", "0x8086": "Intel", "0x15ad": "VMware", "0x80ee": "VirtualBox",
               "0x1234": "QEMU", "0x1af4": "Virtio"}
GPU_MODELS = {("0x1002", "0x9583"): "Radeon HD 2600 XT", ("0x1002", "0x9588"): "Radeon HD 2600 XT",
              ("0x1002", "0x958f"): "Radeon HD 2600 Pro", ("0x1002", "0x9589"): "Radeon HD 2600 Pro"}


async def gpu_name() -> str:
    """Nom de la carte graphique : lspci si présent, sinon lecture directe de /sys (sans erreur affichée)."""
    code, out = await run("sh", "-c", "command -v lspci >/dev/null && lspci 2>/dev/null | grep -iE 'vga|3d|display' | head -1 | cut -d: -f3")
    if code == 0 and out.strip():
        return out.strip()
    try:
        for dev in sorted(Path("/sys/bus/pci/devices").iterdir()):
            if not (dev / "class").read_text().startswith("0x03"):
                continue
            ven, did = (dev / "vendor").read_text().strip(), (dev / "device").read_text().strip()
            driver = (dev / "driver").resolve().name if (dev / "driver").exists() else ""
            name = GPU_MODELS.get((ven, did)) or f"{GPU_VENDORS.get(ven, 'Carte')} {did}"
            return f"{GPU_VENDORS.get(ven, '')} {name}".strip() if (ven, did) in GPU_MODELS else name + (f" (pilote {driver})" if driver else "")
    except OSError:
        pass
    return ""


class BaseSystem:
    mock = False

    async def info(self) -> dict: ...
    async def stats(self) -> dict: ...
    async def get_volume(self) -> dict: ...
    async def set_volume(self, level: int | None = None, delta: int | None = None,
                         mute: bool | None = None) -> dict: ...
    async def network_status(self) -> dict: ...
    async def wifi_scan(self) -> list[dict]: ...
    async def wifi_connect(self, ssid: str, password: str | None) -> dict: ...
    async def display_modes(self) -> dict: ...
    async def set_display_mode(self, mode: str) -> dict: ...
    async def set_keyboard(self, kb: dict) -> bool: ...
    async def power(self, action: str) -> dict: ...

    async def screen_on(self): ...


# --------------------------------------------------------------------------- Linux
class LinuxSystem(BaseSystem):
    def __init__(self):
        self._cpu_prev = None
        self._display = os.environ.get("DISPLAY", ":0")

    # ---- info
    async def info(self) -> dict:
        cpu = N_("Processeur inconnu")
        try:
            for line in Path("/proc/cpuinfo").read_text().splitlines():
                if line.startswith("model name"):
                    cpu = re.sub(r"\s+", " ", line.split(":", 1)[1]).strip()
                    break
        except OSError:
            pass
        gpu = await gpu_name()
        _, model = await run("sh", "-c", "cat /sys/class/dmi/id/product_name 2>/dev/null")
        os_name = "Debian"
        try:
            for line in Path("/etc/os-release").read_text().splitlines():
                if line.startswith("PRETTY_NAME="):
                    os_name = line.split("=", 1)[1].strip('"')
        except OSError:
            pass
        return {
            "hostname": socket.gethostname(), "model": model.strip() or "Mac",
            "cpu": cpu, "cores": os.cpu_count(), "gpu": gpu.strip() or "—",
            "kernel": platform.release(), "os": os_name, "arch": platform.machine(),
            "ip": lan_ip(), "efi": "ia32" if Path("/sys/firmware/efi/fw_platform_size").exists()
            and Path("/sys/firmware/efi/fw_platform_size").read_text().strip() == "32" else
            ("x64" if Path("/sys/firmware/efi").exists() else "BIOS"),
        }

    async def stats(self) -> dict:
        cpu = 0.0
        try:
            vals = list(map(int, Path("/proc/stat").read_text().split("\n", 1)[0].split()[1:]))
            idle, total = vals[3] + vals[4], sum(vals)
            if self._cpu_prev:
                di, dt = idle - self._cpu_prev[0], total - self._cpu_prev[1]
                cpu = 100.0 * (1 - di / dt) if dt else 0.0
            self._cpu_prev = (idle, total)
        except OSError:
            pass
        mem = {}
        try:
            for line in Path("/proc/meminfo").read_text().splitlines():
                k, v = line.split(":", 1)
                mem[k] = int(v.split()[0]) * 1024
        except OSError:
            pass
        temp = None
        for zone in sorted(Path("/sys/class/hwmon").glob("hwmon*/temp*_input")):
            try:
                t = int(zone.read_text()) / 1000
                temp = max(temp or 0, t)
            except (OSError, ValueError):
                pass
        du = shutil.disk_usage("/")
        uptime = float(Path("/proc/uptime").read_text().split()[0])
        load = os.getloadavg()
        return {
            "cpu": round(cpu, 1), "load": [round(x, 2) for x in load],
            "mem_total": mem.get("MemTotal", 0),
            "mem_used": mem.get("MemTotal", 0) - mem.get("MemAvailable", 0),
            "disk_total": du.total, "disk_used": du.used, "temp": temp, "uptime": uptime,
        }

    # ---- audio: PipeWire (wpctl) if present, else ALSA amixer
    async def get_volume(self) -> dict:
        if shutil.which("wpctl"):
            _, out = await run("wpctl", "get-volume", "@DEFAULT_AUDIO_SINK@")
            m = re.search(r"([\d.]+)", out)
            return {"level": round(float(m.group(1)) * 100) if m else 0, "muted": "MUTED" in out}
        _, out = await run("amixer", "-M", "get", "Master")
        m = re.search(r"\[(\d+)%\].*\[(on|off)\]", out)
        if not m:
            return {"level": 0, "muted": False}
        return {"level": int(m.group(1)), "muted": m.group(2) == "off"}

    async def set_volume(self, level=None, delta=None, mute=None) -> dict:
        cur = await self.get_volume()
        if delta is not None:
            level = max(0, min(100, cur["level"] + int(delta)))
        pw = shutil.which("wpctl")
        if level is not None:
            if pw:
                await run("wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", f"{level / 100:.2f}")
            else:
                await run("amixer", "-M", "-q", "set", "Master", f"{level}%")
            if cur["muted"] and mute is None:
                mute = False
        if mute is not None:
            if pw:
                await run("wpctl", "set-mute", "@DEFAULT_AUDIO_SINK@", "1" if mute else "0")
            else:
                await run("amixer", "-q", "set", "Master", "mute" if mute else "unmute")
        return await self.get_volume()

    # ---- network (NetworkManager)
    async def network_status(self) -> dict:
        _, out = await nmcli("-t", "-f", "TYPE,STATE,CONNECTION,DEVICE", "device")
        conns = []
        for line in out.splitlines():
            parts = line.split(":")
            if len(parts) >= 4 and parts[1] == "connected" and parts[0] in ("wifi", "ethernet"):
                conns.append({"type": parts[0], "name": parts[2], "device": parts[3]})
        signal = None
        if any(c["type"] == "wifi" for c in conns):
            _, wl = await nmcli("-t", "-f", "ACTIVE,SIGNAL", "dev", "wifi")
            for line in wl.splitlines():
                if line.startswith("yes:"):
                    signal = int(line.split(":")[1] or 0)
        return {"connected": bool(conns), "connections": conns, "signal": signal, "ip": lan_ip(),
                "wifi": self._wifi_state(out)}

    @staticmethod
    def _wifi_state(devices: str) -> str:
        """ok ; none : pas de carte ; firmware : carte Broadcom sans son micrologiciel ; off : coupé ou inutilisable."""
        states = [p[1] for p in (ln.split(":") for ln in devices.splitlines()) if len(p) > 1 and p[0] == "wifi"]
        if not states:
            return "firmware" if any(Path(f"/sys/module/{m}").exists() for m in ("b43", "b43legacy")) else "none"
        return "off" if all(s in ("unavailable", "unmanaged") for s in states) else "ok"

    async def wifi_scan(self) -> list[dict]:
        _, radio = await nmcli("radio", "wifi")
        if radio.strip() == "disabled":              # coupé par un autre système ou une touche du portable
            await nmcli("radio", "wifi", "on")
            await asyncio.sleep(3)
        _, out = await nmcli("-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "dev", "wifi",
                           "list", "--rescan", "yes", timeout=25)
        seen, nets = set(), []
        for line in out.splitlines():
            parts = re.split(r"(?<!\\):", line)
            if len(parts) < 4 or not parts[1] or parts[1] in seen:
                continue
            seen.add(parts[1])
            nets.append({"ssid": parts[1].replace("\\:", ":"), "signal": int(parts[2] or 0),
                         "secure": parts[3] not in ("", "--"), "active": parts[0] == "*"})
        return sorted(nets, key=lambda n: (-n["active"], -n["signal"]))

    async def wifi_connect(self, ssid, password) -> dict:
        _, known = await nmcli("-t", "-f", "NAME", "connection")
        cmd = ["--wait", "35", "dev", "wifi", "connect", ssid]
        if password:
            cmd += ["password", password]
        code, out = await nmcli(*cmd, timeout=45)
        if code == 0:
            return {"ok": True, "message": f"Connecté à {ssid}"}
        if ssid.replace(":", "\\:") not in known.splitlines():      # essai raté : ne pas le retenter tout seul ensuite
            await nmcli("connection", "delete", "id", ssid)
        if "No network with SSID" in out:
            return {"ok": False, "message": N_("réseau hors de portée")}
        return {"ok": False, "message": N_("mot de passe refusé, ou signal trop faible") if password else out.strip() or N_("pas de réponse")}

    # ---- display (xrandr)
    async def display_modes(self) -> dict:
        _, out = await run("xrandr", "-q", env={"DISPLAY": self._display})
        modes, current, output = [], None, None
        for line in out.splitlines():
            if " connected" in line and output is None:
                output = line.split()[0]
            elif output and line.startswith("   "):
                parts = line.split()
                modes.append(parts[0])
                if "*" in line:
                    current = parts[0]
        return {"output": output, "modes": list(dict.fromkeys(modes)), "current": current}

    async def set_display_mode(self, mode: str) -> dict:
        info = await self.display_modes()
        if mode not in info["modes"]:
            return {"ok": False, "message": N_("Mode inconnu")}
        code, out = await run("xrandr", "--output", info["output"], "--mode", mode,
                              env={"DISPLAY": self._display})
        return {"ok": code == 0, "message": out.strip()}

    async def set_keyboard(self, kb: dict) -> bool:
        layout, variant = KEYBOARDS.get(kb.get("layout"), KEYBOARDS["ch-fr-mac"])
        env = {"DISPLAY": self._display}
        code, _ = await run("setxkbmap", "-model", "pc105", "-layout", layout, "-variant", variant, env=env)
        rate = KEY_REPEAT.get(kb.get("repeat"))
        if kb.get("repeat") == "off":
            await run("xset", "r", "off", env=env)
        else:
            await run("xset", "r", "on", env=env)
            await run("xset", "r", "rate", *(rate or KEY_REPEAT["normal"]), env=env)
        return code == 0

    async def power(self, action: str) -> dict:
        cmds = {
            "poweroff": ["systemctl", "poweroff"],
            # mise en veille : l'ordinateur reste alimenté au ralenti, ventilateurs et disque arrêtés
            "suspend": ["systemctl", "suspend"],
            "reboot": ["systemctl", "reboot"],
            "screen_off": ["xset", "dpms", "force", "off"],
            "restart_shell": ["systemctl", "restart", "chablais-kiosk.service"],
        }
        if action not in cmds:
            return {"ok": False}
        cmd = cmds[action]
        # le serveur tourne sous l'utilisateur « chablais » : sudoers autorise ces commandes
        if cmd[0] == "systemctl" and os.geteuid() != 0:
            cmd = ["sudo", "-n", "/usr/bin/systemctl", *cmd[1:]]
        code, out = await run(*cmd, env={"DISPLAY": self._display})
        return {"ok": code == 0, "message": out.strip()}

    async def screen_on(self):
        await run("xset", "dpms", "force", "on", env={"DISPLAY": self._display})


# --------------------------------------------------------------------------- Mock
class MockSystem(BaseSystem):
    mock = True

    def __init__(self):
        self.volume = {"level": 42, "muted": False}
        self.connected = "Maison-5G"
        self.mode = "1920x1200"
        self.started = time.time()
        self._cpu = 18.0

    async def info(self) -> dict:
        return {"hostname": "chablais-dev", "model": "iMac7,1 (simulé)",
                "cpu": "Intel(R) Core(TM)2 Duo CPU T7300 @ 2.00GHz", "cores": 2,
                "gpu": "AMD/ATI RV630/M76 [Radeon HD 2600 XT/2600 Pro]",
                "kernel": "6.1.0-28-amd64", "os": "Debian GNU/Linux 12 (bookworm)",
                "arch": "x86_64", "ip": lan_ip(), "efi": "ia32", "dev_host": platform.platform()}

    async def stats(self) -> dict:
        self._cpu = max(3, min(97, self._cpu + random.uniform(-9, 9)))
        return {"cpu": round(self._cpu, 1), "load": [0.42, 0.37, 0.31],
                "mem_total": 4 * 1024 ** 3, "mem_used": int((1.1 + random.random() * .2) * 1024 ** 3),
                "disk_total": 160 * 1000 ** 3, "disk_used": 23 * 1000 ** 3,
                "temp": round(52 + random.random() * 6, 1), "uptime": time.time() - self.started + 3600}

    async def get_volume(self) -> dict:
        return dict(self.volume)

    async def set_volume(self, level=None, delta=None, mute=None) -> dict:
        if delta is not None:
            level = self.volume["level"] + int(delta)
        if level is not None:
            self.volume["level"] = max(0, min(100, int(level)))
            self.volume["muted"] = False
        if mute is not None:
            self.volume["muted"] = bool(mute)
        return dict(self.volume)

    async def network_status(self) -> dict:
        return {"connected": bool(self.connected), "signal": 78, "ip": lan_ip(),
                "connections": [{"type": "wifi", "name": self.connected, "device": "wlan0"}]
                if self.connected else []}

    async def wifi_scan(self) -> list[dict]:
        await asyncio.sleep(0.8)
        nets = [("Maison-5G", 78, True), ("Maison", 71, True), ("Freebox-Chablais", 54, True),
                ("Voisin_Leman", 38, True), ("Café du Port", 22, False)]
        return [{"ssid": s, "signal": g, "secure": sec, "active": s == self.connected}
                for s, g, sec in nets]

    async def wifi_connect(self, ssid, password) -> dict:
        await asyncio.sleep(1.2)
        self.connected = ssid
        return {"ok": True, "message": f"Connecté à {ssid} (simulation)"}

    async def display_modes(self) -> dict:
        return {"output": "DVI-0", "modes": ["1920x1200", "1680x1050", "1440x900", "1280x800"],
                "current": self.mode}

    async def set_display_mode(self, mode: str) -> dict:
        self.mode = mode
        return {"ok": True, "message": f"Résolution {mode} (simulation)"}

    async def set_keyboard(self, kb: dict) -> bool:
        return True

    async def power(self, action: str) -> dict:
        return {"ok": True, "message": f"Action « {action} » simulée", "simulated": True}


def make_system(dev: bool) -> BaseSystem:
    if dev or platform.system() != "Linux":
        return MockSystem()
    return LinuxSystem()
