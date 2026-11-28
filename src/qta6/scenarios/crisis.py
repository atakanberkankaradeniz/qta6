"""Precomputed engine results for the crisis management mode (``qta6.game.crisis`` holds the rules).

Per round r the device's noise has drifted by ``DRIFT[r]``. For every option the player can pick, the engine result under the TRUE noise of
round r is stored; mitigation results additionally depend on the round c of the last calibration, whose readout confusion matrix is reused
(an exact, infinite-shot calibration at round c: the only error is that the device has drifted since).
"""

from __future__ import annotations

import math

import numpy as np

from ..circuits.clifford import PayloadSpec, random_clifford_payload
from ..detection.evaluate import build_protected, evaluate_protected
from ..game import crisis as rules
from ..game.missions import DET_PAYLOAD
from ..mitigation.experiments import Strategy, evaluate_strategy, make_task, prepare_task_data
from ..noise.profiles import drifted

SETUP = {
    "drift": [1.0, 1.2, 1.4, 1.6],
    "p_memory": [0.0015, 0.002, 0.0025, 0.003],
    "pools": {"qubits": 51, "shots": 9000},
    "credits": 170.0,
    "options": {"sentinels": [0, 1, 2, 3], "methods": ["unmitigated", "readout", "zne_readout"], "shots": [2000, 4000, 6000], "distances": [3, 5]},
    "calibration": {"shots": 1500},
    "targets": {"fidelity": 0.92, "acceptance": 0.85, "mse_ratio": 0.2, "p_logical": 0.005},
    "accepted_shots": 2000,
    "win": {"min_operational": 10},
}


def build_crisis(size: dict, setup: dict = SETUP) -> dict:
    from .build import correction_rows, profile_obj  # noqa: PLC0415 (avoid an import cycle)
    base_det = profile_obj("gate_dominated")
    base_mit = profile_obj("gate_and_readout")
    payload = random_clifford_payload(PayloadSpec(**DET_PAYLOAD))
    n = payload.num_qubits
    # one protected circuit per number of sentinels: the best valid placement under the noise of round 0 (the hardware does not change)
    circuits = {0: build_protected(payload, 0, base_det)}
    for k in setup["options"]["sentinels"][1:]:
        best = None
        for mask in range(2 ** n):
            targets = [q for q in range(n) if mask >> q & 1]
            if len(targets) != k:
                continue
            try:
                pc = build_protected(payload, k, base_det, targets=targets)
            except ValueError:
                continue
            r = evaluate_protected(pc, base_det)
            if r.validity["checks_valid"] and (best is None or (r.postselected_fidelity or 0) > best[0]):
                best = (r.postselected_fidelity or 0, pc, targets)
        circuits[k] = best[1]
    rounds = []
    task = make_task(3, 2, 4)
    tds = [prepare_task_data(task, drifted(base_mit, f, name=f"crisis_mit_{i}")) for i, f in enumerate(setup["drift"])]
    trials = size["trials"]
    mitigation: dict[str, dict] = {}
    for r, (f, p) in enumerate(zip(setup["drift"], setup["p_memory"])):
        prof = drifted(base_det, f, name=f"crisis_det_{r}")
        det = {}
        for k, pc in circuits.items():
            res = evaluate_protected(pc, prof)
            kappa = res.acceptance
            det[str(k)] = {"sentinels": k, "fidelity": res.postselected_fidelity, "acceptance": kappa,
                           "raw_shots": math.ceil(setup["accepted_shots"] / kappa) if kappa > 0 else 10**9,
                           "extra_two_qubit_gates": res.extra_two_qubit_gates, "unprotected_fidelity": res.unprotected_fidelity}
        mem = {str(d): {k: row[k] for k in ("d", "p", "p_logical", "wilson95", "failures", "trials", "physical_qubits", "rounds", "qubit_rounds")}
               for d, row in correction_rows(p, size["dist_shots"], tuple(setup["options"]["distances"]), seed=40 + r).items()}
        rounds.append({"index": r, "drift": f, "p_memory": p, "detection": det, "memory": mem})
        for T in setup["options"]["shots"]:
            unm = evaluate_strategy(tds[r], Strategy("unmitigated"), T, trials, 70 + r).summary
            for c in range(r + 1):
                A_cal = tds[c].A_true  # the confusion matrix measured at the last calibration
                for meth in setup["options"]["methods"]:
                    if meth == "unmitigated":
                        s = unm
                    else:
                        st = Strategy(meth, scales=(1, 3) if meth == "zne_readout" else (1,), readout="tensor", cal_shots_per_circuit=0,
                                      extrapolation="linear")
                        s = evaluate_strategy(tds[r], st, T, trials, 80 + r, A_fixed=A_cal).summary
                    mitigation[f"{r}|{c}|{meth}|{T}"] = {"method": meth, "shots": T, "mse": s.mse, "bias": s.bias, "variance": s.variance,
                                                         "mse_ratio": s.mse / unm.mse, "trials": trials}
    data = {k: setup[k] for k in ("pools", "credits", "options", "calibration", "targets", "accepted_shots", "win")} | {
        "rounds": rounds, "mitigation": mitigation,
        "notes": {"detection": "Exact density-matrix results of the same protected circuit under the drifted gate noise of each round.",
                  "mitigation": "Monte Carlo over repeated trials; readout correction reuses the confusion matrix of the last calibration (exact at that time).",
                  "memory": "Stim + PyMatching circuit-level memory, d rounds, Wilson 95% interval; target uses the upper bound.",
                  "scope": "A game scenario on synthetic noise. Detection, mitigation and memory are three separate tasks sharing one budget; "
                           "they are not stacked on one circuit."}}
    data["solver"] = rules.solve(data)
    rng = np.random.default_rng(5)
    vectors, plans = [], rules.all_plans(data)
    for _ in range(12):  # conformance vectors: random legal plan sequences replayed by the browser
        st, seq = rules.start(data), []
        for _r in range(len(rounds)):
            legal = [p for p in plans if not rules.check_plan(data, st, p)]
            if not legal:
                break
            p = legal[int(rng.integers(len(legal)))]
            st, res = rules.play_round(data, st, p)
            seq.append({"plan": p, "result": {"n_operational": res["n_operational"], "credits": res["credits"], "operational": res["operational"]}})
        vectors.append({"steps": seq, "final": st})
    data["vectors"] = vectors
    return data
