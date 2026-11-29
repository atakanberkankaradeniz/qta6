"""C12 "Twin Errors": can the syndromes tell which of two devices has correlated errors on a neighbouring pair?

Code: the distance-3 rotated surface code of Stim's ``surface_code:rotated_memory_z`` (data-qubit ids and Z-check supports read off the
generated circuit by ``qta6.correction.surface.data_error_incidence``), code-capacity noise (X errors on data qubits, perfect checks).

* Device "independent": the two pair qubits each flip with probability p, independently (both together: p^2).
* Device "correlated": the pair flips together with probability p (``E(p) X a X b``), never alone.
  Either way each pair qubit flips with probability exactly p. The other seven data qubits flip independently with ``p_bg`` on both devices.

The pair (8, 15) is chosen so that X8 X15 has the same syndrome as a single X1, and X1 X8 X15 is a logical X: a decoder that ignores the
correlation reads the pair error as one flip of qubit 1 and fails. Decoders are exact minimum-error lookup tables for an assumed noise model
(all 2^n combinations of the model's error mechanisms enumerated), applied to the same Stim samples.
"""

from __future__ import annotations

import itertools
from collections import defaultdict

import numpy as np
import stim

from ..correction.surface import data_error_incidence
from ..game.scoring import Component, higher_better, lower_better
from ..statistics.intervals import wilson_interval
from .extension_missions import _dims, _out, cond

PAIR, PARTNER = (8, 15), 1  # X8 X15 ~ X1 (same syndrome); X1 X8 X15 is a logical X


def code() -> dict:
    inc = data_error_incidence(3)
    data = sorted(inc["detectors"])
    checks: dict[int, list[int]] = defaultdict(list)
    for q in data:
        for d in inc["detectors"][q]:
            checks[d].append(q)
    logical_z = [q for q in data if inc["observable"][q]]
    return {"data": data, "checks": {d: sorted(qs) for d, qs in sorted(checks.items())}, "logical_z": logical_z,
            "coords": inc["data_coords"]}


def device_circuit(c: dict, kind: str, p: float, p_bg: float) -> stim.Circuit:
    a, b = PAIR
    s = stim.Circuit()
    s.append("R", c["data"])
    s.append("X_ERROR", [q for q in c["data"] if q not in PAIR], p_bg)
    if kind == "independent":
        s.append("X_ERROR", [a, b], p)
    else:
        s.append("CORRELATED_ERROR", [stim.target_x(a), stim.target_x(b)], p)
    for qs in c["checks"].values():
        s.append("MPP", stim.target_combined_paulis([stim.target_z(q) for q in qs]))
    s.append("MPP", stim.target_combined_paulis([stim.target_z(q) for q in c["logical_z"]]))
    k = len(c["checks"])
    for i in range(k):
        s.append("DETECTOR", [stim.target_rec(-(k + 1) + i)])
    s.append("OBSERVABLE_INCLUDE", [stim.target_rec(-1)], 0)
    return s


def mechanisms(c: dict, model: str, p: float, p_bg: float) -> list[tuple[float, int, int]]:
    """(probability, syndrome bitmask, logical flip) of every independent error mechanism of a noise model."""
    det_of = {q: sum(1 << d for d, qs in c["checks"].items() if q in qs) for q in c["data"]}
    obs_of = {q: int(q in c["logical_z"]) for q in c["data"]}
    out = [(p_bg, det_of[q], obs_of[q]) for q in c["data"] if q not in PAIR]
    if model == "independent":
        out += [(p, det_of[q], obs_of[q]) for q in PAIR]
    else:
        out.append((p, det_of[PAIR[0]] ^ det_of[PAIR[1]], obs_of[PAIR[0]] ^ obs_of[PAIR[1]]))
    return out


def ml_table(mech: list[tuple[float, int, int]], n_checks: int) -> np.ndarray:
    """Exact minimum-error decoder: for every syndrome, the logical flip with the larger total probability (ties: no flip)."""
    prob = np.zeros((1 << n_checks, 2))
    for bits in itertools.product((0, 1), repeat=len(mech)):
        w, s, o = 1.0, 0, 0
        for on, (pm, sm, om) in zip(bits, mech):
            w *= pm if on else 1 - pm
            if on:
                s ^= sm
                o ^= om
        prob[s, o] += w
    return (prob[:, 1] > prob[:, 0]).astype(np.uint8)


def pair_marginals(kind: str, p: float) -> dict[str, float]:
    """Exact per-qubit and joint flip probabilities of the pair (the quantity both devices share, and the one they do not)."""
    return {"single": p, "both": p * p if kind == "independent" else p}


def _rate(x: np.ndarray) -> dict:
    k, n = int(x.sum()), int(x.size)
    lo, hi = wilson_interval(k, n)
    return {"k": k, "n": n, "rate": k / n, "wilson95": [lo, hi]}


def build_correlated_pair(m: dict, cfg: dict, size: dict):
    c = code()
    p, p_bg, seed = cfg["p"], cfg["p_bg"], cfg["seed"]
    n_rec, shots = cfg["record_rounds"], cfg["shots"][size["profile"]]
    ids = list(c["checks"])  # detector order = MPP order
    shared = [i for i, d in enumerate(ids) if set(PAIR) <= set(c["checks"][d])]
    one_side = [i for i, d in enumerate(ids) if len(set(PAIR) & set(c["checks"][d])) == 1]
    far = [i for i, d in enumerate(ids) if not set(PAIR) & set(c["checks"][d])]
    assert len(shared) == 1 and len(one_side) == 1 and len(far) == 2, (shared, one_side, far)
    s0, s1 = shared[0], one_side[0]
    label = {s0: "S0", s1: "S1", far[0]: "S2", far[1]: "S3"}
    devices = cfg["devices"]  # {"1": "correlated", "2": "independent"} - which label hides which model
    tables = {mod: ml_table(mechanisms(c, mod, p, p_bg), len(ids)) for mod in ("independent", "correlated")}
    stats, records, results = {}, {}, {}
    for j, (dev, kind) in enumerate(sorted(devices.items())):
        circ = device_circuit(c, kind, p, p_bg)
        rec = circ.compile_detector_sampler(seed=seed + 10 * j).sample(n_rec)
        records[dev] = ["".join(str(int(b)) for b in row) for row in rec[: cfg["shown_rounds"]]]
        stats[dev] = {"S1": _rate(rec[:, s1]), "S0": _rate(rec[:, s0]), "S0+S1": _rate(rec[:, s0] & rec[:, s1]),
                      "S2 or S3": _rate(rec[:, far[0]] | rec[:, far[1]])}
        det, obs = circ.compile_detector_sampler(seed=seed + 10 * j + 1).sample(shots, separate_observables=True)
        syn = det.astype(np.int64) @ (1 << np.arange(len(ids)))
        for dec, tab in tables.items():
            f = int((tab[syn] != obs[:, 0]).sum())
            lo, hi = wilson_interval(f, shots)
            results[(dev, dec)] = {"failures": f, "shots": shots, "p_logical": f / shots, "wilson95": [lo, hi]}
    corr_dev = next(d for d, k in devices.items() if k == "correlated")
    ind_dev = next(d for d, k in devices.items() if k == "independent")
    # which statistics really separate the two devices (95 % intervals disjoint) - only those count as supporting evidence
    separating = sorted(r for r in stats[corr_dev] if stats[corr_dev][r]["wilson95"][1] < stats[ind_dev][r]["wilson95"][0]
                        or stats[ind_dev][r]["wilson95"][1] < stats[corr_dev][r]["wilson95"][0])
    if not {"S0", "S0+S1"} & set(separating):
        raise RuntimeError(f"C12: the shown syndrome statistics do not separate the devices: {stats}")
    rows = ["S1", "S0", "S0+S1", "S2 or S3"]
    row_text = {"S1": "S1 (touches only qubit 8 of the pair): how often it fires", "S0": "S0 (touches both pair qubits): how often it fires",
                "S0+S1": "S0 and S1 firing in the same round", "S2 or S3": "S2 or S3 (far from the pair): how often they fire"}
    outs = {}
    for dev, obs_row, dec in itertools.product(sorted(devices), rows, ("independent", "correlated")):
        right_dev, right_obs, right_dec = dev == corr_dev, obs_row in separating, dec == "correlated"
        r_mine = results[(corr_dev, dec)]
        conds = [cond("device", "Identify the device with correlated pair errors", right_dev, f"yours: device {dev}"),
                 cond("evidence", "Support it with a statistic that really differs between the devices", right_obs, f"yours: {obs_row}"),
                 cond("decoder", f"Install the decoder with the lower logical failure on device {corr_dev}", right_dec,
                      f"yours: {100 * r_mine['p_logical']:.2f}% ({r_mine['failures']} of {r_mine['shots']:,})")]
        comps = [Component("diagnosis", float(right_dev), float(right_dev), 0.4, "deterministic rule"),
                 Component("evidence", float(right_obs), float(right_obs), 0.2, "deterministic rule"),
                 Component("logical failure", r_mine["p_logical"], lower_better(r_mine["p_logical"], 0, 0.1), 0.4, "statistical")]
        comparison = {"columns": ["device", "decoder", "logical failures", "runs", "failure rate", "95% interval"],
                      "fmt": [None, None, "int", "int", "pct", "interval"],
                      "rows": [[f"device {d}", "pair-aware" if k == "correlated" else "independent", results[(d, k)]["failures"], results[(d, k)]["shots"],
                                results[(d, k)]["p_logical"], results[(d, k)]["wilson95"]] for d in sorted(devices) for k in ("independent", "correlated")]}
        expl = {"plain": (f"Device {corr_dev} has the correlated pair. " if right_dev else f"Device {dev} is the independent one: device {corr_dev} has the correlated pair. ")
                + f"S0 fires when exactly one of qubits 8 and 15 flips; a pair that always flips together never fires it. "
                + f"On device {corr_dev} the pair error has the alarm pattern of a single flip of qubit 1, so the independent decoder 'corrects' qubit 1 "
                  f"and completes a logical X.",
                "scientific": "Both devices give every pair qubit the same flip probability $p$; they differ only in the joint probability ($p^2$ or $p$). "
                              "Single-qubit statistics such as S1's rate cannot see that; a check that compares the two qubits (S0) can. A decoder is a "
                              "rule for the most likely logical class under an assumed noise model: the model with the pair mechanism is right on one "
                              "device and wrong on the other.",
                "math": r"$P(X_8)=P(X_{15})=p$ on both; $P(X_8X_{15})=p^2$ (independent) or $p$ (correlated). $X_8X_{15}$ and $X_1$ have the same "
                        r"syndrome and $X_1X_8X_{15}$ is a logical $X$, so the decision for that syndrome compares $P(X_8X_{15})$ with $P(X_1)+P(X_3)$.",
                "refs": ["research/06_surface_code_decoders.md"]}
        key = f"{dev}|{obs_row}|{dec}"
        outs[key] = _out(key, {"device": dev, "evidence": obs_row, "decoder": dec}, [
            {"label": f"logical failure on device {corr_dev} with your decoder", "value": r_mine["p_logical"], "fmt": "pct"},
            {"label": "95% interval", "value": r_mine["wilson95"], "fmt": "interval"},
            {"label": "runs (same samples for both decoders)", "value": shots, "fmt": "int"}],
            conds, comps, expl, {}, "monte_carlo", comparison=comparison, seed=seed)
    short = {"S1": "S1 fires", "S0": "S0 fires", "S0+S1": "S0 and S1 together", "S2 or S3": "S2 or S3 fires"}
    stat_rows = [[short[r], *[x for d in sorted(devices) for x in (stats[d][r]["rate"], stats[d][r]["wilson95"])]] for r in rows]
    devs = sorted(devices)
    ui = {"question": (f"Two devices run the same distance-3 surface code. On both, data qubits 8 and 15 (neighbours) each flip with probability "
                       f"{100 * p:g}% per round; the other qubits with {100 * p_bg:g}%. On one device the pair flips together. Which one - and which "
                       "decoder do you install there?"),
          "dims": _dims({"device": [(d, f"device {d}") for d in devs],
                         "evidence": [(r, row_text[r]) for r in rows],
                         "decoder": [("independent", "Independent decoder (assumes every qubit flips on its own)"),
                                     ("correlated", "Pair-aware decoder (knows that 8 and 15 can flip together)")]}),
          "dim_labels": {"device": "1 · Which device has correlated errors?", "evidence": "2 · Which observation supports it?",
                         "decoder": "3 · Decoder for that device"},
          "evidence": {"title": f"Syndrome records: {n_rec} rounds per device", "checks": [label[i] for i in range(len(ids))],
                       "check_qubits": {label[i]: c["checks"][ids[i]] for i in range(len(ids))},
                       "records": records, "columns": [f"in {n_rec} rounds", *[x for d in devs for x in (f"device {d}", "95% interval")]],
                       "fmt": [None, *["pct", "interval"] * len(devs)], "rows": stat_rows},
          "model_limits": ("Code-capacity model: X errors on data qubits only, perfect check measurements, one fixed neighbouring pair. Samples from Stim "
                           "(X_ERROR and CORRELATED_ERROR); decoders are exact minimum-error lookup tables for their assumed model, applied to the same "
                           "samples. Real correlated noise (crosstalk, leakage, cosmic rays) is broader than one pair; this is the smallest case "
                           "that shows the effect.")}
    ref = {"winning_keys": sorted(k for k, o in outs.items() if o["success"]), "correlated_device": corr_dev, "separating_statistics": separating,
           "pair": list(PAIR), "partner": PARTNER, "stats": stats, "decoder_results": {f"{d}|{k}": v for (d, k), v in results.items()},
           "pair_marginals": {d: pair_marginals(k, p) for d, k in devices.items()}}
    return ui, outs, ref
