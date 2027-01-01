"""« Tester la mise en veille » : essaie une à une les corrections d'image de chablais-ecran.

Sur les anciennes puces Radeon, l'image peut revenir rouge. Chaque essai endort l'ordinateur, qui se réveille
seul, puis demande si les couleurs sont bonnes ; sinon la TV redémarre (image propre) et passe au suivant.
La première correction bonne en 3 secondes au plus est gardée dans veille.json, lu par chablais-ecran.
"""
import asyncio
import json
import secrets
from pathlib import Path
from .langues import N_

FIXES = {
    "registres": N_("Réglages de la dalle remis"),
    "mode": N_("Sortie écran reprogrammée"),
    "puce": N_("Carte graphique réinitialisée"),
    "bios": N_("Programme de la carte relancé"),
    "legere": N_("Veille légère"),
}
MAX_SECONDS = 3
RESULT = Path("/run/chablais-veille.json")


class SleepTest:
    def __init__(self, data_dir: Path, live, dev=False):
        self.path, self.dev, self.live = data_dir / "veille.json", dev, live
        try:
            self.data = json.loads(self.path.read_text())
            assert isinstance(self.data, dict)
        except (OSError, ValueError, AssertionError):
            self.data = {}
        t = self.test
        # l'ordinateur a redémarré sans réponse : il est resté bloqué, ou l'écran était illisible
        if t and t.get("phase") in ("sleeping", "asked") and t.get("boot") != self._boot():
            self._record(False, N_("Pas de réponse : l'ordinateur a redémarré"))

    @property
    def test(self):
        return self.data.get("test")

    @staticmethod
    def _boot():
        try:
            return Path("/proc/sys/kernel/random/boot_id").read_text().strip()
        except OSError:
            return ""

    @staticmethod
    def order():
        """« bios » n'a de sens que démarré en mode BIOS : en EFI, le programme de la carte n'est pas en mémoire."""
        return [f for f in FIXES if f != "bios" or not Path("/sys/firmware/efi").exists()]

    def available(self):
        return self.dev or (not self.live and Path("/sys/module/radeon").exists())

    def _save(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data, ensure_ascii=False))
        tmp.replace(self.path)

    def status(self):
        t, order = self.test, self.order()
        return {"ok": True, "available": self.available(), "fix": FIXES.get(self.data.get("fix")), "total": len(order),
                "max": MAX_SECONDS, "test": t and {**t, "results": [{**r, "name": FIXES[r["fix"]]} for r in t["results"]]}}

    def start(self):
        self.data["test"] = {"phase": "ready", "step": 0, "fix": self.order()[0], "results": []}
        self._save()

    def stop(self):
        if self.test:
            self.data["last"] = self.data.pop("test")       # gardé pour le diagnostic
            self._save()

    async def sleep(self, suspend):
        t = self.test
        t.update(phase="sleeping", id=secrets.randbelow(10**9), boot=self._boot())
        self._save()
        res = {}
        try:
            await suspend()
            if self.dev:
                res = {"seconds": 1.8, "changes": ["7a94 : 01110111 > 00000000"]}
            for _ in range(0 if self.dev else 90):          # la commande peut rendre la main avant la veille
                try:
                    r = json.loads(RESULT.read_text())
                    if r.get("id") == t["id"]:
                        res = r
                        break
                except (OSError, ValueError):
                    pass
                await asyncio.sleep(0.5)
        finally:
            t.update(phase="asked", slept=bool(res), seconds=res.get("seconds"), changes=res.get("changes", []))
            self._save()

    def _record(self, good, note=""):
        t, order = self.test, self.order()
        t["results"].append({"fix": t["fix"], "good": good, "seconds": t.pop("seconds", None),
                             "changes": t.pop("changes", []), "note": note})
        t["step"] += 1
        if t["step"] < len(order):
            t.update(phase="ready", fix=order[t["step"]])
        else:
            t["phase"] = "done"
        self._save()

    def answer(self, good):
        """Vrai si la correction est gardée."""
        t = self.test
        s, fix = t.get("seconds"), t["fix"]
        kept = bool(good and t.get("slept") and s is not None and s <= MAX_SECONDS)
        self._record(bool(good and t.get("slept")), "" if t.get("slept") else N_("L'ordinateur ne s'est pas endormi"))
        if kept:
            self.data["fix"] = fix
            self.stop()
        return kept

    def keep(self, fix):
        """Correction bonne mais plus lente, gardée à la demande."""
        if fix in FIXES:
            self.data["fix"] = fix
        self.stop()
