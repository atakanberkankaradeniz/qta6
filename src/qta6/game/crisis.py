"""Crisis management mode: keep three districts running for several rounds on shared, drifting resources.

Every round the player plans, for one shared pool of qubits and shots and a credit budget that carries over between rounds:

* **Neon Labs** - number of sentinels (ancilla qubits) for the detection circuit; its raw shots are ``ceil(accepted / acceptance)``;
* **Sunset Bay** - a mitigation method and its shot budget; readout correction reuses the confusion matrix of the LAST calibration;
* **Quantum Core** - the code distance of the memory (physical qubits, qubit-rounds);
* optionally a **calibration refresh** - costs shots and credits now; it re-measures the device, so the estimates the player plans with
  become current and the readout matrix is fresh.

The noise drifts every round. Plans are made on the estimates of the last calibration; outcomes are the engine's results under the
TRUE noise of the round (precomputed in ``qta6.scenarios.crisis``). A district is operational in a round when it meets its own target.
This module holds the rules (mirrored in the browser and conformance-tested) and an exact dynamic-programming solver used to prove that
the scenario can be won and to report the best achievable result.
"""

from __future__ import annotations

import math
from functools import lru_cache

from .economy import credit_cost

DISTRICTS = ("neon_labs", "sunset_bay", "quantum_core")


def qubits_of(d: int) -> int:
    return 2 * d * d - 1


def estimates(data: dict, cal_round: int, plan: dict) -> dict:
    """What the player sees while planning: the engine's results as of the last calibration."""
    rd = data["rounds"][cal_round]
    k, meth, d = str(plan["sentinels"]), plan["mitigation"], str(plan["distance"])
    return {"detection": rd["detection"][k], "mitigation": data["mitigation"][f"{cal_round}|{cal_round}|{meth}"],
            "memory": rd["memory"][d]}


def check_plan(data: dict, state: dict, plan: dict) -> str | None:
    """Reason a plan is refused before it runs (None = allowed): qubit pool, planned shots, credits."""
    pools = data["pools"]
    cal = state["calibrated"] if not plan["calibrate"] else state["round"]
    est = estimates(data, cal, plan)
    q = plan["sentinels"] + qubits_of(plan["distance"])
    if q > pools["qubits"]:
        return f"needs {q} qubits, the pool has {pools['qubits']}"
    shots = (data["calibration"]["shots"] if plan["calibrate"] else 0) + est["mitigation"]["shots"] + est["detection"]["raw_shots"]
    if shots > pools["shots"]:
        return f"needs about {shots} shots (estimate), the pool has {pools['shots']}"
    # credits are reserved for the worst case: the detection run may use every shot left in the pool (its true acceptance is unknown)
    left = pools["shots"] - (data["calibration"]["shots"] if plan["calibrate"] else 0) - est["mitigation"]["shots"]
    c = credit_cost(round_units(data, plan, left, est["detection"]))
    if c > state["credits"] + 1e-9:
        return f"may cost up to {c:.1f} credits, {state['credits']:.1f} left"
    return None


def reserved_credits(data: dict, state: dict, plan: dict) -> float:
    cal = state["calibrated"] if not plan["calibrate"] else state["round"]
    est = estimates(data, cal, plan)
    left = data["pools"]["shots"] - (data["calibration"]["shots"] if plan["calibrate"] else 0) - est["mitigation"]["shots"]
    return credit_cost(round_units(data, plan, left, est["detection"]))


def round_units(data: dict, plan: dict, det_shots: int, det: dict) -> dict:
    meth_shots = int(plan["mitigation"].split("|")[1])
    d = plan["distance"]
    return {"ancilla_qubits": plan["sentinels"], "extra_two_qubit_gates": det["extra_two_qubit_gates"],
            "shots": (data["calibration"]["shots"] if plan["calibrate"] else 0) + meth_shots + det_shots,
            "qubit_rounds": qubits_of(d) * d, "calibration_refresh": 1 if plan["calibrate"] else 0}


def play_round(data: dict, state: dict, plan: dict) -> tuple[dict, dict]:
    """Run one round with the TRUE noise of the round. Raises ValueError for a refused plan."""
    why = check_plan(data, state, plan)
    if why:
        raise ValueError(why)
    r = state["round"]
    cal = r if plan["calibrate"] else state["calibrated"]
    rd = data["rounds"][r]
    tgt = data["targets"]
    det = rd["detection"][str(plan["sentinels"])]
    mit = data["mitigation"][f"{r}|{cal}|{plan['mitigation']}"]
    mem = rd["memory"][str(plan["distance"])]
    left = data["pools"]["shots"] - (data["calibration"]["shots"] if plan["calibrate"] else 0) - mit["shots"]
    det_shots = min(det["raw_shots"], max(0, left))
    enough = det["raw_shots"] <= left
    ok = {"neon_labs": bool(enough and det["fidelity"] >= tgt["fidelity"] and det["acceptance"] >= tgt["acceptance"]),
          "sunset_bay": bool(mit["mse_ratio"] <= tgt["mse_ratio"]),
          "quantum_core": bool(mem["wilson95"][1] <= tgt["p_logical"])}
    units = round_units(data, plan, det_shots, det)
    credits = credit_cost(units)
    res = {"round": r, "calibrated_round": cal, "operational": ok, "n_operational": sum(ok.values()), "credits": round(credits, 6),
           "units": units, "ran_out_of_shots": not enough,
           "true": {"fidelity": det["fidelity"], "acceptance": det["acceptance"], "raw_shots": det["raw_shots"], "mse_ratio": mit["mse_ratio"],
                    "p_logical": mem["p_logical"], "p_logical_upper": mem["wilson95"][1]}}
    new = {"round": r + 1, "calibrated": cal, "credits": round(state["credits"] - credits, 6),
           "operational": state["operational"] + res["n_operational"]}
    return new, res


def start(data: dict) -> dict:
    return {"round": 0, "calibrated": 0, "credits": float(data["credits"]), "operational": 0}


def all_plans(data: dict) -> list[dict]:
    o = data["options"]
    return [{"calibrate": c, "sentinels": k, "mitigation": f"{m}|{t}", "distance": d}
            for c in (False, True) for k in o["sentinels"] for m in o["methods"] for t in o["shots"] for d in o["distances"]]


def solve(data: dict, credit_step: float = 0.5) -> dict:
    """Exact best result (most operational district-rounds, then most credits left) by dynamic programming over (round, last calibration,
    credits). Credits are rounded DOWN to ``credit_step`` in the memo key, so the optimum found is achievable (conservative)."""
    plans = all_plans(data)
    R = len(data["rounds"])

    @lru_cache(maxsize=None)
    def best(r: int, cal: int, cred_key: int) -> tuple[int, float, tuple]:
        if r == R:
            return 0, cred_key * credit_step, ()
        st = {"round": r, "calibrated": cal, "credits": cred_key * credit_step, "operational": 0}
        top = (-1, -1.0, ())
        for i, p in enumerate(plans):
            if check_plan(data, st, p):
                continue
            nxt, res = play_round(data, st, p)
            sub = best(r + 1, nxt["calibrated"], int(math.floor(nxt["credits"] / credit_step + 1e-9)))
            cand = (res["n_operational"] + sub[0], sub[1], (i,) + sub[2])
            if cand[:2] > top[:2]:
                top = cand
        return top

    n, left, seq = best(0, 0, int(math.floor(data["credits"] / credit_step)))
    return {"max_operational": n, "credits_left_lower_bound": left, "plan": [plans[i] for i in seq], "of": 3 * R}


def replay(data: dict, plans: list[dict]) -> tuple[dict, list[dict]]:
    st, log = start(data), []
    for p in plans:
        st, res = play_round(data, st, p)
        log.append(res)
    return st, log
