"""Compare benchmark / export outputs of the working tree with the versions committed at a given revision.

Used for the Phase 4 scientific regression check: visual and gameplay changes must not alter physics. Wall-clock and
machine-dependent fields are ignored; everything else must agree to a tight tolerance.
Usage: python scripts/compare_results.py [revision] [--benchmarks-only] [--glob 'results/**/*_standard.json']
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IGNORE_SUBSTR = ("seconds", "runtime", "_s\"", "us_per_shot", "throughput", "latency", "build_seconds", "git_revision", "source_revision", "generated", "timestamp", "decode_us",
                 "matching_", "created", "machine", "cpu", "platform", "ram", "disk")
IGNORE_FILES = ("performance_",)


def flat(x, path=""):
    if isinstance(x, dict):
        for k, v in x.items():
            yield from flat(v, f"{path}/{k}")
    elif isinstance(x, list):
        for i, v in enumerate(x):
            yield from flat(v, f"{path}[{i}]")
    else:
        yield path, x


def ignored(path: str) -> bool:
    low = path.lower()
    return any(s.strip('"') in low for s in IGNORE_SUBSTR)


def compare(old: dict, new: dict, rtol=1e-9, atol=1e-12):
    a = {p: v for p, v in flat(old) if not ignored(p)}
    b = {p: v for p, v in flat(new) if not ignored(p)}
    diffs, n, worst = [], 0, 0.0
    for p in sorted(set(a) | set(b)):
        if p not in a or p not in b:
            diffs.append((p, "missing", a.get(p), b.get(p)))
            continue
        x, y = a[p], b[p]
        n += 1
        if isinstance(x, (int, float)) and isinstance(y, (int, float)) and not isinstance(x, bool):
            if math.isnan(x) and math.isnan(y):
                continue
            d = abs(x - y)
            worst = max(worst, d / max(abs(x), abs(y), 1e-300))
            if d > atol + rtol * max(abs(x), abs(y)):
                diffs.append((p, "value", x, y))
        elif x != y:
            diffs.append((p, "value", x, y))
    return n, worst, diffs


def protected_files(rev: str, pattern: str) -> list[str]:
    """The benchmark files that exist at ``rev`` (the protected set): taken from git, so a file deleted since is reported, not skipped."""
    out = subprocess.run(["git", "ls-tree", "-r", "--name-only", rev, "--", "results"], cwd=ROOT, capture_output=True, text=True)
    if out.returncode:
        raise SystemExit(f"cannot list results/ at {rev}: {out.stderr.strip()}")
    return sorted(p for p in out.stdout.split() if Path(p).match(pattern.replace("**/", "")) or Path(p).match(pattern)
                  if not Path(p).name.startswith(IGNORE_FILES))


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description="Compare committed benchmark results (and by default the campaign data) with the working tree.")
    ap.add_argument("revision", nargs="?", default="HEAD", help="git revision of the reference results (default HEAD)")
    ap.add_argument("--benchmarks-only", action="store_true",
                    help="compare only the protected scientific benchmark files (results/**/*_standard.json); the campaign data are excluded")
    ap.add_argument("--glob", default="results/**/*_standard.json", help="pattern of the benchmark files")
    a = ap.parse_args(argv)  # unknown arguments are an error, never silently ignored
    rev = a.revision
    rels = protected_files(rev, a.glob)
    if not rels:
        print(f"no benchmark files match {a.glob} at {rev}")
        return 1
    if not a.benchmarks_only:
        rels.append("frontend/public/data/campaign.json")
    total_n, total_d, ok = 0, 0, True
    for rel in rels:
        p = ROOT / rel
        old = subprocess.run(["git", "show", f"{rev}:{rel}"], cwd=ROOT, capture_output=True, text=True)
        if old.returncode:
            print(f"{rel}: not present at {rev} (new file)")
            continue
        if not p.exists():
            print(f"{rel}: MISSING in the working tree (protected at {rev})")
            ok = False
            total_d += 1
            continue
        n, worst, diffs = compare(json.loads(old.stdout), json.loads(p.read_text()))
        total_n += n
        total_d += len(diffs)
        print(f"{rel}: {n} numeric/text leaves compared, {len(diffs)} differences, worst relative difference {worst:.2e}")
        for d in diffs[:8]:
            print("   ", d)
        ok &= not diffs
    scope = f"{len(rels)} protected benchmark files" if a.benchmarks_only else f"{len(rels) - 1} benchmark files and the campaign data"
    print(f"TOTAL {scope}, {total_n} leaves, {total_d} differences -> {'IDENTICAL' if ok else 'DIFFERENT'} (timings, revisions and machine fields ignored)")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
