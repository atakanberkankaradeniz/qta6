"""Check relative Markdown links in README.md and docs/ (inline and reference-style), resolved against the containing file.

External URLs (http, https, mailto, ...) and pure in-page anchors are ignored, and so is everything inside fenced code blocks and inline
code. A link to a file#anchor is checked for the file only. Prints the number of links checked and every failure; exit 1 on failures.

Usage: python scripts/check_md_links.py [files or directories ...]   (default: README.md docs)
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
INLINE = re.compile(r"!?\[(?:[^\]\[]|\[[^\]]*\])*\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
REFDEF = re.compile(r"^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+.*)?$", re.M)
SCHEME = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.-]*:")


def strip_code(text: str) -> str:
    text = re.sub(r"^(```|~~~).*?^\1\s*$", "", text, flags=re.M | re.S)  # fenced blocks
    return re.sub(r"`[^`\n]*`", "", text)                                # inline code


def links(path: Path) -> list[str]:
    text = strip_code(path.read_text(encoding="utf-8"))
    return [m.group(1) for m in INLINE.finditer(text)] + [m.group(1) for m in REFDEF.finditer(text)]


def check(paths: list[Path]) -> tuple[int, list[str]]:
    checked, failures = 0, []
    for md in paths:
        for target in links(md):
            if SCHEME.match(target) or target.startswith("#"):
                continue
            rel = unquote(target.split("#", 1)[0].split("?", 1)[0])
            if not rel:
                continue
            checked += 1
            dest = (ROOT / rel.lstrip("/")) if rel.startswith("/") else (md.parent / rel)
            if not dest.exists():
                failures.append(f"{md.relative_to(ROOT)}: {target}")
    return checked, failures


def main(argv: list[str]) -> int:
    args = argv or ["README.md", "docs"]
    files: list[Path] = []
    for a in args:
        p = ROOT / a
        files += sorted(p.rglob("*.md")) if p.is_dir() else [p]
    checked, failures = check(files)
    print(f"{len(files)} Markdown files, {checked} relative links checked, {len(failures)} broken")
    for f in failures:
        print("  BROKEN", f)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
