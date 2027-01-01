#!/usr/bin/env python3
"""Vérifie les traductions : chaque texte marqué dans le code (t, tx, N_) doit exister dans les 7 fichiers,
avec les mêmes repères {nom}. Affiche aussi (simple avertissement) les textes qui semblent français et ne
sont pas marqués. Code de sortie 1 en cas de problème.

    python build/verifier-langues.py            contrôle
    python build/verifier-langues.py --cles     liste toutes les clés (JSON)
"""
import ast
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = {"en": ROOT / "shell" / "langues" / "en.json",
         **{c: ROOT / "langues" / f"{c}.json" for c in ("de", "it", "es", "pt", "nl", "zh")}}
PYTHON = [*sorted((ROOT / "server" / "chablais").glob("*.py")),
          ROOT / "build/config/includes.chroot/usr/local/bin/chablais-update"]
JS = [p for d in ("shell/js", "remote") for p in sorted((ROOT / d).rglob("*.js")) if "vendor" not in p.parts]

HOLE = re.compile(r"\{\w+\}")
ACCENT = re.compile(r"[àâçéèêëîïôûùœÀÂÇÉÈÊÎÔ]")
WORDS = re.compile(r"(?:^|[\s(«'’])(?:le|la|les|des|du|une|et|pas|sur|pour|avec|vos|votre|est|sont|aucun|aucune|dans|à)(?=[\s,.!?)»]|$)", re.I)

# textes français volontaires : noms propres, contenus suisses et portugais, données de démonstration, journaux…
ALLOWED_FILES = {"devdata.py", "__main__.py", "config.py", "langues.py"}
ALLOWED = re.compile(
    r"^(Vidéos|Videos|Musique|Téléphone|Images|Français|Português|Español|Rádio|RTP .*|Wikipédia|Le Messager|MétéoSuisse|"
    r"19h30|Météo|Temps présent|Passe-moi les jumelles|Couleurs locales|Ski alpin|C'est pas sorcier|éclectique, jazz|"
    r"généraliste|pop, électro|Café du Port|RTS La Première|Lac Léman.*|Couleur 3)$")


def unquote(raw):
    """Contenu d'une chaîne JavaScript, sans ses échappements."""
    def sub(m):
        c = m.group(1)
        if c[0] == "u":
            return chr(int(c[1:].strip("{}"), 16))
        if c[0] == "x":
            return chr(int(c[1:], 16))
        return {"n": "\n", "t": "\t", "r": "\r"}.get(c, c)
    return re.sub(r"\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)", sub, raw, flags=re.S)


def js_strings(src):
    """(ligne, code qui précède, texte, avec_substitution) pour chaque chaîne, hors commentaires."""
    out = []
    i, n, code = 0, len(src), []

    def before():
        return "".join(code[-40:])

    def scan(i, closing=None):
        depth = 0
        while i < n:
            c = src[i]
            if src.startswith("//", i):
                j = src.find("\n", i)
                i = n if j < 0 else j
                continue
            if src.startswith("/*", i):
                j = src.find("*/", i + 2)
                i = n if j < 0 else j + 2
                continue
            if c in "'\"":
                j = i + 1
                while j < n and src[j] != c and src[j] != "\n":
                    j += 2 if src[j] == "\\" else 1
                out.append((src.count("\n", 0, i) + 1, before(), unquote(src[i + 1:j]), False))
                code.append('"')
                i = j + 1
                continue
            if c == "`":
                line, prev, parts, sub = src.count("\n", 0, i) + 1, before(), [], False
                j = i + 1
                start = j
                while j < n and src[j] != "`":
                    if src[j] == "\\":
                        j += 2
                    elif src.startswith("${", j):
                        parts.append(src[start:j])
                        sub = True
                        code.append("{")
                        j = scan(j + 2, "}")
                        start = j
                    else:
                        j += 1
                parts.append(src[start:j])
                out.append((line, prev, unquote("{}".join(parts)), sub))
                code.append('"')
                i = j + 1
                continue
            if c == "/":
                last = before().rstrip()
                if not last or last[-1] in "(,=:[!&|?{};+-*%<>~^" or last.endswith("return"):
                    j, cls = i + 1, False
                    while j < n and src[j] != "\n" and (cls or src[j] != "/"):
                        if src[j] == "\\":
                            j += 1
                        elif src[j] in "[]":
                            cls = src[j] == "["
                        j += 1
                    code.append('"')
                    i = j + 1
                    continue
            if closing:
                if c == "{":
                    depth += 1
                elif c == "}":
                    if not depth:
                        code.append("}")
                        return i + 1
                    depth -= 1
            code.append(c)
            i += 1
        return i

    scan(0)
    return out


def french(text):
    text = HOLE.sub("", text)
    return bool(len(text) > 2 and (ACCENT.search(text) or WORDS.search(text)))


def collect():
    keys, warnings, problems = {}, [], []
    for path in JS:
        src = path.read_text("utf-8")
        name = path.relative_to(ROOT).as_posix()
        for line, prev, text, sub in js_strings(src):
            call = re.search(r"(?<![\w.$])(t|tx|N_)\(\s*$|\.\.\.(t)\(\s*$", prev)
            if call:
                if sub:
                    problems.append(f"{name}:{line} clé non littérale : {text!r}")
                else:
                    keys.setdefault(text, f"{name}:{line}")
            elif french(text) and not ALLOWED.match(text) and not re.search(r"console\.\w+\($", prev):
                warnings.append(f"{name}:{line} {text!r}")
    for path in PYTHON:
        tree = ast.parse(path.read_text("utf-8"))
        name = path.relative_to(ROOT).as_posix()
        quiet = set()
        for node in ast.walk(tree):
            if isinstance(node, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and ast.get_docstring(node):
                quiet.add(id(node.body[0].value))
            if isinstance(node, ast.Call):
                called = ast.unparse(node.func)
                if called == "N_" and node.args and isinstance(node.args[0], ast.Constant):
                    keys.setdefault(node.args[0].value, f"{name}:{node.lineno}")
                    quiet.add(id(node.args[0]))
                elif re.match(r"(log|logging|logger)\.", called):
                    quiet.update(id(a) for a in ast.walk(node))
        if path.name in ALLOWED_FILES or path.name == "chablais-update":
            continue                                        # chablais-update : textes recopiés dans messages.js
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in quiet \
                    and french(node.value) and not ALLOWED.match(node.value):
                warnings.append(f"{name}:{node.lineno} {node.value!r}")
    manifest = json.loads((ROOT / "remote" / "manifest.webmanifest").read_text("utf-8"))
    for field in ("name", "short_name", "description"):
        if field in manifest and french(manifest[field]):
            keys.setdefault(manifest[field], "remote/manifest.webmanifest")
    return keys, warnings, problems


def main():
    keys, warnings, problems = collect()
    if "--cles" in sys.argv:
        print(json.dumps(list(keys), ensure_ascii=False, indent=0))
        return 0
    for code, path in FILES.items():
        try:
            pairs = json.loads(path.read_text("utf-8"), object_pairs_hook=list)
        except (OSError, ValueError) as e:
            problems.append(f"{code} : fichier illisible ({e})")
            continue
        table = dict(pairs)
        if len(table) != len(pairs):
            problems.append(f"{code} : clés en double")
        problems += [f"{code} : manque {k!r} ({keys[k]})" for k in keys if k not in table]
        problems += [f"{code} : inutilisée {k!r}" for k in table if k not in keys]
        for key, value in table.items():
            if not isinstance(value, str) or not value.strip():
                problems.append(f"{code} : traduction vide {key!r}")
            elif sorted(HOLE.findall(key.split("::", 1)[-1])) != sorted(HOLE.findall(value)):
                problems.append(f"{code} : repères différents {key!r} → {value!r}")
    if warnings:
        print(f"--- {len(warnings)} texte(s) peut-être non traduit(s) :")
        print("\n".join(warnings))
    if problems:
        print(f"--- {len(problems)} problème(s) :")
        print("\n".join(problems))
        return 1
    print(f"Traductions complètes : {len(keys)} clés × {len(FILES)} langues.")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
