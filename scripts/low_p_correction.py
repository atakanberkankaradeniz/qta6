"""More data at a low physical error rate: d = 3, 5, 7 at p = 0.001, independent seeds, pooled with exact and Wilson intervals.

The committed benchmark saw ONE logical failure in 60 000 shots at d = 7, p = 0.001: far too few to estimate a suppression factor. This
script adds independent repetitions (each seed is a separate Stim sampling stream decoded by PyMatching), pools them, and reports every
interval. A ratio between distances is only given as an interval built from the two Clopper-Pearson bounds (conservative), never as a
point value from a handful of failures.

Usage: python scripts/low_p_correction.py [--shots-per-seed 200000] [--seeds 10] [--out results/correction_low_p.json]
Writes a NEW file; the protected legacy benchmark files are not touched.
"""

from __future__ import annotations

import argparse
import json
import platform
import time
from pathlib import Path

from qta6.correction.surface import run_memory
from qta6.core.provenance import git_revision, software_versions
from qta6.statistics.intervals import clopper_pearson_interval, wilson_interval  # noqa: F401

ROOT = Path(__file__).resolve().parents[1]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--shots-per-seed", type=int, default=200_000)
    ap.add_argument("--seeds", type=int, default=10)
    ap.add_argument("--p", type=float, default=0.001)
    ap.add_argument("--distances", type=int, nargs="+", default=[3, 5, 7])
    ap.add_argument("--out", default=str(ROOT / "results" / "correction_low_p.json"))
    a = ap.parse_args(argv)
    t0 = time.perf_counter()
    rows = {}
    for d in a.distances:
        per_seed = []
        for s in range(a.seeds):
            r = run_memory(d, d, a.p, a.shots_per_seed, seed=1000 + 37 * s + d)
            per_seed.append({"seed": r.seed, "trials": r.trials, "failures": r.failures})
        f = sum(x["failures"] for x in per_seed)
        n = sum(x["trials"] for x in per_seed)
        rows[str(d)] = {"distance": d, "rounds": d, "p": a.p, "trials": n, "failures": f, "p_logical": f / n,
                        "wilson95": list(wilson_interval(f, n)), "clopper_pearson95": list(clopper_pearson_interval(f, n)), "per_seed": per_seed}
    ratios = {}
    ds = sorted(rows, key=int)
    for lo, hi in zip(ds, ds[1:]):
        a_lo, a_hi = rows[lo]["clopper_pearson95"], rows[hi]["clopper_pearson95"]
        ratios[f"{lo}->{hi}"] = {"point": (rows[lo]["p_logical"] / rows[hi]["p_logical"]) if rows[hi]["failures"] else None,
                                 "conservative_interval": [a_lo[0] / a_hi[1] if a_hi[1] > 0 else None, (a_lo[1] / a_hi[0]) if a_hi[0] > 0 else None],
                                 "note": "ratio of logical failure rates; the interval combines the two Clopper-Pearson bounds (conservative); "
                                         "a point value is reported only for context and must not be quoted without the interval"}
    out = {"generated_by": "scripts/low_p_correction.py", "source_revision": git_revision(), "software": software_versions(),
           "machine": {"platform": platform.platform(), "python": platform.python_version()},
           "model": "Stim rotated_memory_z, uniform circuit-level depolarizing noise p on gates, resets, measurements and idle data; rounds = d; "
                    "PyMatching on the detector error model",
           "rows": rows, "ratios": ratios, "seconds": round(time.perf_counter() - t0, 1),
           "note": "Stim's sampler is deterministic per seed on one machine and version; other machines give different but statistically equivalent "
                   "samples. The committed 60 000-shot result (one failure at d = 7) is left unchanged in results/."}
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(out, indent=1))
    print(json.dumps({d: {k: r[k] for k in ("trials", "failures", "p_logical", "wilson95")} for d, r in rows.items()}, indent=1))
    print(json.dumps(ratios, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
