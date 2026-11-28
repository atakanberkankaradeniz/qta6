"""Mission grading: success is a gate, efficiency is ranked only among passing plans.

Two separate indicators are exported for every executed action:

* **mission result** - every scientific goal and every budget condition met (``success``), with the goals met out of the goals set;
* **efficiency** - how good a *passing* plan is compared with the best passing plan of the same mission (``quality / best passing quality``).

The pedagogical ``score`` combines them so that the order can never invert: a failed plan scores 0, a passing plan scores
``PASS_FLOOR + (100 - PASS_FLOOR) * efficiency`` (60 to 100). A plan that misses a goal cannot be compensated by spending fewer resources:
before this rule, C6 gave the failing distance 3 (fewer qubits) a higher score (86.2) than the only passing distance 5 (79.9).

``quality`` is the old weighted component score (game-design weights, see ``scoring.py``); it is kept, with its breakdown, to explain the
efficiency of passing plans.
"""

from __future__ import annotations

import math
from typing import Iterable

PASS_FLOOR = 60.0
RULE = ("Mission result first: every goal and budget condition must be met, otherwise the attempt scores 0. "
        "Passing plans score 60 to 100: 60 + 40 x efficiency, where efficiency = this plan's quality / the best passing plan's quality.")

RESOURCE_LABEL = {"ancilla_qubits": "ancilla qubits", "extra_two_qubit_gates": "extra two-qubit gates", "shots": "shots",
                  "physical_qubits": "physical qubits", "qubit_rounds": "qubit-rounds", "calibration_refresh": "calibration refreshes",
                  "credits": "credits"}


def pass_score(efficiency: float) -> float:
    v = PASS_FLOOR + (100.0 - PASS_FLOOR) * max(0.0, min(1.0, efficiency))
    return math.floor(10 * v + 0.5) / 10  # half-up, exactly like the browser's Math.round(10 * v) / 10


def goals(o: dict) -> dict:
    conds = o.get("conditions") or []
    if not conds:
        return {"met": int(bool(o.get("success"))), "total": 1}
    return {"met": sum(1 for c in conds if c["met"]), "total": len(conds)}


def resource_use(units: dict, caps: dict, credits_used: float | None = None, credit_cap: float | None = None) -> list[dict]:
    """What an action consumed against the mission budget (capped resources first, then the uncapped ones it used)."""
    rows = []
    for k, v in units.items():
        if not v:
            continue
        rows.append({"resource": k, "label": RESOURCE_LABEL.get(k, k.replace("_", " ")), "used": v, "cap": caps.get(k)})
    if credits_used is not None:
        rows.append({"resource": "credits", "label": "credits", "used": round(credits_used, 3), "cap": credit_cap})
    rows.sort(key=lambda r: (r["cap"] is None, r["resource"]))
    return rows


def failure_summary(o: dict, use: list[dict], cheapest_pass_credits: float | None = None) -> str:
    """One plain sentence: which goals were missed (with the measured value when known) and how the resources were used."""
    missed = [c for c in (o.get("conditions") or []) if not c["met"]]
    parts = []
    for c in missed:
        parts.append(c["text"] + (f" ({c['value']})" if c.get("value") else ""))
    spent = []
    for r in use:
        if r["cap"]:
            spent.append(f"{r['label']} {_fmt(r['used'])} of {_fmt(r['cap'])} ({100 * r['used'] / r['cap']:.0f}%)")
        else:
            spent.append(f"{r['label']} {_fmt(r['used'])}")
    s = "Goal missed: " + "; ".join(parts) + "." if parts else "Goal missed."
    if spent:
        s += " Resources used: " + ", ".join(spent) + "."
    mine = next((r["used"] for r in use if r["resource"] == "credits"), None)
    if missed and mine is not None and cheapest_pass_credits is not None and mine < cheapest_pass_credits - 1e-9             and all(c["id"] != "budget" for c in missed):
        s += (" This plan was cheaper than every passing plan, but savings never make up for a missed goal: "
              "a plan that misses a target scores 0.")
    return s


def _fmt(x: float) -> str:
    return f"{x:g}" if isinstance(x, (int, float)) and abs(x) >= 1e-3 else f"{x:.3g}"


def grade_table(outcomes: dict[str, dict], caps: dict, credit_cap: float | None, credit_of=None) -> dict:
    """Grade a precomputed action table in place; returns a summary for the mission reference.

    Only outcomes with a weighted score are graded (infeasible actions keep ``score=None``)."""
    graded = {k: o for k, o in outcomes.items() if o.get("feasible") is not False and o.get("score") is not None}
    for o in graded.values():
        o.setdefault("quality", o["score"])
    passers = [o for o in graded.values() if o.get("success")]
    best = max((o["quality"] for o in passers), default=None)
    cost = {id(o): (credit_of(o.get("units") or {}) if credit_of else None) for o in graded.values()}
    cheapest = min((cost[id(o)] for o in passers if cost[id(o)] is not None), default=None)
    for o in graded.values():
        o["goals"] = goals(o)
        o["resource_use"] = resource_use(o.get("units") or {}, caps, cost[id(o)], credit_cap)
        if o.get("success"):
            eff = 1.0 if not best else o["quality"] / best
            o["efficiency"] = round(eff, 4)
            o["score"] = pass_score(eff)
        else:
            o["efficiency"] = None
            o["score"] = 0.0
            o.setdefault("explanation", {})
            o["explanation"] = dict(o["explanation"]) | {"verdict": failure_summary(o, o["resource_use"], cheapest)}
    return {"passing_plans": len(passers), "best_passing_quality": best, "rule": RULE}


def grade_live(success: bool, efficiency: float) -> float:
    """Score of a live-evaluated action (manual decoding, diagnosis, repetition): 0 when failed, 60-100 when passed."""
    return pass_score(efficiency) if success else 0.0


def all_scores(outcomes: Iterable[dict]) -> list[float]:
    return [o["score"] for o in outcomes if o.get("score") is not None]
