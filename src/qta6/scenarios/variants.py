"""Verified mission variants: the same mission with different, automatically audited parameters.

A fixed scenario can be memorised (D1's winning sentinels, C3's three instances). Each mission listed here gets up to ``N_VARIANTS``
extra variants built by the same scientific engine with changed parameters: circuit structure and error locations (payload seed),
noise strength or dominant error, ancilla / qubit budgets, syndrome patterns and edge weights (decoding seeds and ``p``), and the age of
the calibration (drift factor). Candidates are tried in order and a candidate is kept only if it passes three automatic checks:

1. **solvable** - :func:`qta6.game.solvability.mission_issues` finds no problem (every decoding instance has a winning correction, ...);
2. **fits the budget** - at least one winning action is affordable on a fresh wallet (part of ``mission_issues`` for action tables);
3. **teaches the concept** - a mission-specific lesson check, e.g. in D5 the most protected plan really is worse than no protection.

Rejected candidates are reported (``generator.variants``), never shipped.
"""

from __future__ import annotations

import copy
from typing import Callable

from ..game.solvability import mission_issues, winning_actions

N_VARIANTS = 5  # extra to the original scenario


# ------------------------------------------------------------------------------------------------ lesson checks
def _feasible(e):
    return [o for o in e["outcomes"].values() if o.get("feasible") is not False and o.get("conditions") is not None]


def detection_needed(e) -> tuple[bool, str]:
    base = e["outcomes"].get(f"0|{e['ui']['modes'][0]}")
    wins = winning_actions(e)
    ok = bool(wins) and base is not None and not base.get("success")
    return ok, "a sentinel plan wins and running without sentinels does not"


def efficiency_matters(e) -> tuple[bool, str]:
    wasteful = [o for o in _feasible(e) if all(c["met"] for c in o["conditions"] if c["id"] != "efficient")
                and any(c["id"] == "efficient" and not c["met"] for c in o["conditions"])]
    return bool(wasteful) and bool(winning_actions(e)), "some plan meets the fidelity target with more sentinels than needed"


def protection_paradox(e) -> tuple[bool, str]:
    valid = [o for o in _feasible(e) if o["validity"]["checks_valid"]]
    if not valid:
        return False, "no valid protected plan"
    most = max(valid, key=lambda o: (o["ancilla_qubits"], o["key"]))
    hurts = (most["postselected_fidelity"] is None or most["postselected_fidelity"] < most["baseline_fidelity"]
             or most["acceptance"] < e["config_public"]["min_acceptance"])
    return hurts and bool(winning_actions(e)), "the most protected plan is worse than no protection (fidelity or acceptance)"


def ambiguous_syndrome(e) -> tuple[bool, str]:
    cons = e["reference"]["consistent"]
    return sum(cons.values()) >= 2 and not all(cons.values()), "the alarm is consistent with several locations but not all"


def readout_needed(e) -> tuple[bool, str]:
    outs = _feasible(e)
    none_fails = all(not o["success"] for o in outs if o["choice"]["readout"] == "none")
    return none_fails and any(o["success"] for o in outs), "readout mitigation is required to reach the target"


def split_matters(e) -> tuple[bool, str]:
    outs = _feasible(e)
    return any(o["success"] for o in outs) and not all(o["success"] for o in outs), "some calibration shares win and others lose"


def zne_needed(e) -> tuple[bool, str]:
    outs = _feasible(e)
    return all(not o["success"] for o in outs if o["choice"]["scales"] == "1") and any(o["success"] for o in outs), \
        "the bias target needs zero-noise extrapolation"


def boundary_needed(e) -> tuple[bool, str]:
    insts = {i["id"]: i for i in e["ui"]["instances"]}
    ok = all(any(insts[r["id"]]["edges"][k]["v"] is None for k in r["mwpm_edges"]) for r in e["reference"]["instances"])
    return ok, "every instance's minimum-weight correction uses a boundary edge"


def logical_trap(e) -> tuple[bool, str]:
    ok = all(r["mwpm_logical"] != r["hidden_logical_flip"] and {"saves", "trap"} <= set(r.get("paths", {}))
             for r in e["reference"]["instances"])
    return ok, "MWPM fails, and a saving and a trapping syndrome-clearing correction both exist"


def solvable_only(e) -> tuple[bool, str]:
    return True, "solvable"


def distance_tradeoff(e) -> tuple[bool, str]:
    rows = sorted(e["outcomes"].values(), key=lambda o: o["d"])
    budget = e["ui"]["qubit_budget"]
    small, large = rows[0], rows[-1]
    ok = small["physical_qubits"] <= budget and not small["success"] and any(o["success"] for o in rows) \
        and large["physical_qubits"] > budget
    return ok, "the smallest distance fits but misses the target, a larger one passes, the largest does not fit"


def stale_calibration_risk(e) -> tuple[bool, str]:
    r = e["reference"]
    return r["stale_best_true_regret"] > 0.15 and bool(winning_actions(e)), "the strategy that looked best on the stale calibration has > 15% regret"


# ------------------------------------------------------------------------------------------------ candidates
def _det(seed: int, depth: int = 6, **cfg) -> dict:
    return {"config": {"payload": {"n": 4, "depth": depth, "seed": seed}, **cfg}, "label": f"core circuit #{seed}" + (f", depth {depth}" if depth != 6 else "")}


def _c6(p: float, budget: int, target: float) -> dict:
    return {"config": {"p": p, "qubit_budget": budget, "target_pl": target},
            "resources": {"caps": {"physical_qubits": budget}},
            "texts": {"constraints": [f"At most {budget} physical qubits"],
                      "success_conditions": [rf"Logical failure $p_L\le {100 * target:g}\%$", "Within the qubit budget"],
                      "story": f"A memory must hold below {100 * target:g}% logical failure at physical error rate {100 * p:g}%. "
                               f"You have {budget} physical qubits. Choose the code distance."},
            "label": f"p = {100 * p:g}%, {budget} qubits, target {100 * target:g}%"}


def _seeds(base: int, k: int, n: int, **cfg) -> dict:
    seeds = [base + 100 * k + i for i in range(n)]
    return {"config": {"instances": [{"seed": s} for s in seeds], **cfg},
            "label": "new syndromes" + (f", p = {cfg['p']:g}" if "p" in cfg else "")}


CANDIDATES: dict[str, tuple[Callable, list[dict]]] = {
    "D1": (detection_needed, [_det(s) for s in (5, 7, 9, 11, 13, 17, 19, 23, 29, 31)]),
    "D2": (efficiency_matters, [_det(s) for s in (5, 7, 9, 11, 13, 17, 19, 23, 29, 31)]),
    "D3": (ambiguous_syndrome, [{"config": {"seed": s, "payload": {"n": 4, "depth": 6, "seed": ps}}, "label": f"new alarm #{s}"}
                                for s, ps in ((6, 3), (7, 3), (8, 5), (9, 5), (10, 7), (11, 7), (12, 9), (13, 11))]),
    "D5": (protection_paradox, [_det(s, depth=2) | {"label": f"shallow core #{s}"} for s in (2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)]),
    "M1": (readout_needed, [{"config": {"task": {"n": 3, "depth": 2, "seed": s}, "total": t}, "resources": {"caps": {"shots": t}},
                             "texts": {"constraints": [f"Total shots fixed at {t} (calibration included)"]}, "label": f"task #{s}, {t} shots"}
                            for s, t in ((5, 8000), (6, 8000), (7, 6000), (8, 10000), (9, 8000), (10, 6000), (11, 10000), (12, 8000), (13, 6000))]),
    "M2": (split_matters, [{"config": {"task": {"n": 3, "depth": 2, "seed": s}, "total": t}, "resources": {"caps": {"shots": t}},
                            "texts": {"constraints": [f"Total shots fixed at {t}"]}, "label": f"task #{s}, {t} shots"}
                           for s, t in ((5, 8000), (6, 6000), (7, 10000), (8, 8000), (9, 6000), (10, 10000), (11, 8000), (12, 6000), (13, 8000), (14, 10000))]),
    "M3": (zne_needed, [{"config": {"task": {"n": 3, "depth": 2, "seed": s}}, "label": f"task #{s}"} for s in (5, 6, 7, 8, 9, 10, 11)]),
    "C2": (solvable_only, [_seeds(1, k, 3) for k in range(1, 8)]),
    "C3": (solvable_only, [_seeds(11, k, 3, p=p) for k, p in zip(range(1, 9), (0.08, 0.1, 0.12, 0.08, 0.1, 0.12, 0.1, 0.08))]),
    "C4": (boundary_needed, [_seeds(21, k, 3) for k in range(1, 9)]),
    "C5": (logical_trap, [_seeds(31, k, 2) for k in range(1, 9)]),
    "C8": (solvable_only, [_seeds(51, k, 3) for k in range(1, 14)]),
    "C6": (distance_tradeoff, [_c6(0.003, 60, 0.004), _c6(0.0025, 60, 0.003), _c6(0.0035, 60, 0.006), _c6(0.003, 55, 0.005),
                               _c6(0.004, 60, 0.008), _c6(0.002, 60, 0.002), _c6(0.0025, 70, 0.0025), _c6(0.0035, 65, 0.007)]),
    "O2": (stale_calibration_risk, [{"config": {"drift": f}, "label": f"calibration {f:g}x out of date"} for f in (2.0, 3.0, 3.5, 1.8, 4.0, 2.2, 2.8)]),
}


def _merge(a: dict, b: dict) -> dict:
    out = copy.deepcopy(a)
    for k, v in b.items():
        out[k] = _merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def build_variants(m: dict, size: dict, build_entry: Callable[[dict], dict]) -> tuple[list[dict], dict]:
    """Variants of mission ``m`` (beyond the original) and an audit report. ``build_entry(mission_def)`` runs the scientific builder and
    returns the exported mission entry (ui, outcomes, reference, resources, ...)."""
    if m["id"] not in CANDIDATES:
        return [], {}
    lesson, cands = CANDIDATES[m["id"]]
    kept, rejected = [], []
    for i, c in enumerate(cands):
        if len(kept) >= N_VARIANTS:
            break
        md = _merge(m, {"config": c.get("config", {}), "resources": c.get("resources", {})})
        for k, v in c.get("texts", {}).items():
            md[k] = v
        try:
            e = build_entry(md)
        except RuntimeError as err:  # e.g. no instance with the requested property in the search budget
            rejected.append({"candidate": i, "reason": str(err)})
            continue
        issues = mission_issues(e)
        ok, why = lesson(e)
        if issues or not ok:
            rejected.append({"candidate": i, "label": c["label"], "reason": "; ".join(issues) or f"lesson not shown: {why}"})
            continue
        kept.append({"id": f"v{len(kept) + 1}", "label": c["label"], "params": c.get("config", {}), "lesson": why,
                     **{k: e[k] for k in ("ui", "outcomes", "reference", "resources", "config_public")},
                     **{k: md[k] for k in c.get("texts", {})}})
    return kept, {"kept": len(kept), "rejected": rejected, "lesson": lesson.__name__}
