"""Playable missions built on the scientific extensions (twirling, PEC, exact decoder comparison) and on correlated matching.

All five use the generic ``choice`` workspace: a few named options, every combination precomputed by the engine. Each mission states the
limits of its model in ``ui.model_limits``; in particular the code-capacity results (independent X errors, perfect measurements) are not a
statement about circuit-level noise.
"""

from __future__ import annotations

import itertools
import math
import time

import numpy as np

from ..extensions import decoders_exact as de
from ..extensions import pec, twirling
from ..game.scoring import Component, higher_better, lower_better, score_from_components
from ..statistics.intervals import wilson_interval


def cond(id: str, text: str, met: bool, value: str | None = None) -> dict:
    d = {"id": id, "text": text, "met": bool(met)}
    if value is not None:
        d["value"] = value
    return d


def _out(key: str, choice: dict, metrics: list[dict], conds: list[dict], comps: list[Component], expl: dict, units: dict, kind: str, **extra) -> dict:
    sc = score_from_components(comps)
    return {"key": key, "choice": choice, "metrics": metrics, "conditions": conds, "success": all(c["met"] for c in conds),
            "score": sc["score"], "score_breakdown": sc, "explanation": expl, "units": units, "result_kind": kind, **extra}


def _dims(spec: dict[str, list[tuple[str, str]]]) -> dict:
    return {k: [{"value": v, "label": lab} for v, lab in opts] for k, opts in spec.items()}


# ------------------------------------------------------------------------------------------------ M7 coherent build-up (twirling)
def build_twirling(m: dict, cfg: dict, size: dict):
    th, Ls = cfg["theta"], cfg["depths"]
    curve = twirling.table(th, list(range(1, max(Ls) + 1)))
    outs = {}
    for tw, L in itertools.product(("off", "on"), Ls):
        f = twirling.twirled_flip_probability(th, L) if tw == "on" else twirling.coherent_flip_probability(th, L)
        analytic = (1 - (1 - 2 * math.sin(th / 2) ** 2) ** L) / 2 if tw == "on" else math.sin(L * th / 2) ** 2
        conds = [cond("depth", rf"Run at least {cfg['min_depth']} layers (the city circuit's depth)", L >= cfg["min_depth"], f"yours: {L} layers"),
                 cond("flip", rf"Flip probability $\le {100 * cfg['max_flip']:g}\%$", f <= cfg["max_flip"], f"yours: {100 * f:.2f}%")]
        comps = [Component("depth delivered", L, higher_better(L, 0, max(Ls)), 0.5, "exact"),
                 Component("flip probability", f, lower_better(f, 0, cfg["max_flip"]), 0.5, "exact")]
        expl = {"plain": (f"After {L} layers the qubit flips with probability {100 * f:.2f}%. "
                          + ("Twirling turned the small rotations into random Pauli flips, whose probabilities add." if tw == "on" else
                             "Each layer rotates the qubit a little further: the amplitudes add, so the error grows like the square of the depth.")),
                "scientific": r"A coherent over-rotation $e^{-i\theta X/2}$ applied $L$ times is $e^{-iL\theta X/2}$: the flip probability is "
                              r"$\sin^2(L\theta/2)\approx(L\theta/2)^2$. Pauli twirling replaces each rotation by its twirled channel (a flip with "
                              r"$p_X=\sin^2(\theta/2)$), whose errors add in probability: $\frac{1-(1-2p_X)^L}{2}\approx L\theta^2/4$. One layer has the same error either way.",
                "math": r"$P_{\mathrm{coh}}(L)=\sin^2\!\frac{L\theta}{2}$, $P_{\mathrm{tw}}(L)=\frac{1-(1-2p_X)^L}{2}$ with $p_X=\sin^2\frac{\theta}{2}$.",
                "refs": ["research/04_error_mitigation.md"]}
        outs[f"{tw}|{L}"] = _out(f"{tw}|{L}", {"twirl": tw, "depth": str(L)}, [
            {"label": "flip probability after the circuit", "value": f, "fmt": "pct"},
            {"label": "closed form (check)", "value": analytic, "fmt": "pct"},
            {"label": "error of ONE layer (same with and without twirling)", "value": math.sin(th / 2) ** 2, "fmt": "pct"}],
            conds, comps, expl, {}, "exact_numerical")
    ui = {"question": "The city's control line over-rotates every gate by a small, fixed angle. Do you twirl, and how deep can the circuit be?",
          "dims": _dims({"twirl": [("off", "No twirling (coherent errors)"), ("on", "Pauli twirling")], "depth": [(str(L), f"{L} layers") for L in Ls]}),
          "dim_labels": {"twirl": "Twirling", "depth": "Circuit depth"},
          "chart": {"title": "Flip probability against depth", "x": "layers", "y": "flip probability", "log_y": False,
                    "series": [{"name": "coherent", "pts": [[r["layers"], r["coherent"]] for r in curve]},
                               {"name": "twirled", "pts": [[r["layers"], r["twirled"]] for r in curve]}],
                    "threshold": {"y": cfg["max_flip"], "label": f"target {100 * cfg['max_flip']:g}%"}},
          "model_limits": "One qubit, a fixed over-rotation about X, ideal twirling (the exact average over the Paulis), exact density matrices. "
                          "It shows how coherent errors accumulate; it says nothing about how a device implements twirling, about two-qubit gates, "
                          "or about the extra circuit instances twirling needs in practice."}
    return ui, outs, {"winning_keys": sorted(k for k, o in outs.items() if o["success"])}


# ------------------------------------------------------------------------------------------------ M8 PEC budget
def build_pec(m: dict, cfg: dict, size: dict):
    L, p, target = cfg["layers"], cfg["p"], cfg["target_mse"]
    trials = cfg["trials"][size["profile"]]
    g = pec.gamma_depolarizing(p)
    rows = {}
    for i, N in enumerate(cfg["budgets"]):
        rows[(N, "fresh")] = pec.compare(L, p, N, trials, 100 + i)
        rows[(N, "stale")] = pec.compare(L, p, N, trials, 200 + i, p_model=cfg["p_model_stale"])
    labels = {"unmitigated": "No mitigation", "zne_linear_1_3": "ZNE, linear (scales 1, 3)", "zne_richardson_1_3_5": "ZNE, Richardson (1, 3, 5)",
              "pec": "PEC with a freshly learned noise model", "pec_stale": "PEC with last week's noise model"}
    outs = {}
    for meth, N in itertools.product(labels, cfg["budgets"]):
        src = rows[(N, "stale" if meth == "pec_stale" else "fresh")]["estimators"]["pec" if meth.startswith("pec") else meth]
        units = {"shots": N} | ({"calibration_refresh": 1} if meth == "pec" else {})
        conds = [cond("mse", rf"Estimate accurate: $\mathrm{{MSE}}\le {target:g}$", src["mse"] <= target, f"yours: {src['mse']:.4g}")]
        comps = [Component("MSE", src["mse"], lower_better(src["mse"], 0, target), 0.7, "statistical", f"{trials} repeated estimates"),
                 Component("shots", N, lower_better(N, 0, max(cfg["budgets"])), 0.3, "deterministic rule")]
        overhead = g ** (2 * L) if meth.startswith("pec") else 1.0
        expl = {"plain": {"unmitigated": "Without mitigation the noise biases the estimate; more shots only make it precisely wrong.",
                          "zne_linear_1_3": "Linear extrapolation from two noise levels removes part of the bias, but the decay is exponential, not linear.",
                          "zne_richardson_1_3_5": "Richardson extrapolation removes more bias and pays for it in variance.",
                          "pec": rf"PEC is unbiased with the right noise model, but each sample is weighted by $\gamma^L={g ** L:.2f}$: the variance is about {overhead:.1f} times larger, so it needs many shots.",
                          "pec_stale": "PEC inverts the noise model it is given: with an out-of-date model the inversion is wrong and the estimate is biased, however many shots you take."}[meth],
                "scientific": rf"Bias ${src['bias']:+.4f}$, variance ${src['variance']:.3g}$, $\mathrm{{MSE}}=\mathrm{{bias}}^2+\mathrm{{variance}}={src['mse']:.3g}$ over {trials} independent estimates with {N} shots each.",
                "math": r"PEC: $\hat E=\gamma^L\,\mathrm{sign}\cdot o$, $\mathrm{Var}\approx\gamma^{2L}/N$, $\gamma=\frac{3/f-1}{2}$, $f=1-\frac{4p}{3}$.",
                "refs": ["research/04_error_mitigation.md"]}
        outs[f"{meth}|{N}"] = _out(f"{meth}|{N}", {"method": meth, "shots": str(N)}, [
            {"label": "MSE", "value": src["mse"], "fmt": "sci"}, {"label": "bias", "value": src["bias"], "fmt": "signed"},
            {"label": "variance", "value": src["variance"], "fmt": "sci"},
            {"label": "sampling overhead (variance factor)", "value": overhead, "fmt": "x"}],
            conds, comps, expl, units, "monte_carlo", trials=trials)
    curve = [{"name": labels[meth], "pts": [[N, outs[f"{meth}|{N}"]["metrics"][0]["value"]] for N in cfg["budgets"]]} for meth in labels]
    ui = {"question": f"A {L}-layer circuit with {100 * p:g}% depolarizing noise per layer. The ideal value is 1. Which estimator, and how many shots?",
          "dims": _dims({"method": list(labels.items()), "shots": [(str(N), f"{N:,} shots") for N in cfg["budgets"]]}),
          "dim_labels": {"method": "Estimator", "shots": "Shot budget"},
          "chart": {"title": "Mean squared error against the shot budget", "x": "shots", "y": "MSE", "log_y": True, "log_x": True, "series": curve,
                    "threshold": {"y": target, "label": f"target {target:g}"}},
          "model_limits": "One qubit, Hadamard layers, a known single-qubit depolarizing channel, Pauli-frame simulation. The noise model is given, "
                          "not learned (a real PEC needs a noise-learning experiment, and its own errors). Not a statement about real devices or non-Pauli noise."}
    return ui, outs, {"winning_keys": sorted(k for k, o in outs.items() if o["success"]), "gamma_per_layer": g}


# ------------------------------------------------------------------------------------------------ C9 decoder duel
def build_decoder_duel(m: dict, cfg: dict, size: dict):
    p, target = cfg["p"], cfg["target_pl"]
    rows = {}
    for d in cfg["distances"]:
        dist = de.joint_distribution(d, p)
        ops = de.expected_operations(d, p, dist)
        rows[d] = {"ml": de.ml_failure(dist), "mwpm": de.decoder_failure(dist, de.mwpm_predictor(d, p)),
                   "union_find": de.decoder_failure(dist, de.union_find_predictor(d, p)), "ops": ops}
    max_ops = max(r["ops"][k] for r in rows.values() for k in ("mwpm", "union_find"))
    outs = {}
    names = {"mwpm": "Minimum-weight perfect matching", "union_find": "Union-find"}
    for dec, d in itertools.product(names, cfg["distances"]):
        r = rows[d]
        pl, ops = r[dec], r["ops"][dec]
        conds = [cond("target", rf"Logical failure $p_L\le {100 * target:g}\%$ (exact)", pl <= target, f"yours: {100 * pl:.2f}%")]
        comps = [Component("logical failure", pl, lower_better(pl, 0, target), 0.5, "exact"),
                 Component("decoder operations per syndrome (model)", ops, lower_better(ops, 0, max_ops), 0.5, "deterministic rule",
                           "operation-count model of textbook implementations; not a latency measurement")]
        expl = {"plain": f"{names[dec]} at distance {d} fails with probability {100 * pl:.2f}% (the best possible decoder: {100 * r['ml']:.2f}%), "
                         f"using about {ops:.0f} elementary operations per syndrome in the cost model.",
                "scientific": "Union-find grows clusters around defects and peels a correction inside each cluster: almost linear time, slightly worse corrections. "
                              "MWPM finds the minimum-weight correction. Both are compared with exact maximum likelihood on the same distribution.",
                "math": r"$p_L=\sum_s P(s)\,P(\text{wrong class}\mid s,\text{decoder})$, computed exactly with a Walsh-Hadamard transform over all syndromes.",
                "refs": ["research/06_surface_code_decoders.md"]}
        outs[f"{dec}|{d}"] = _out(f"{dec}|{d}", {"decoder": dec, "distance": str(d)}, [
            {"label": "logical failure (exact)", "value": pl, "fmt": "pct"}, {"label": "best possible (maximum likelihood)", "value": r["ml"], "fmt": "pct"},
            {"label": "operations per syndrome (model)", "value": ops, "fmt": "int"}], conds, comps, expl, {}, "exact_numerical")
    ui = {"question": f"Independent bit-flips with p = {100 * p:g}% on a surface-code memory. Which decoder, at which distance, meets the target - and at what cost?",
          "dims": _dims({"decoder": list(names.items()), "distance": [(str(d), f"distance {d}") for d in cfg["distances"]]}),
          "dim_labels": {"decoder": "Decoder", "distance": "Code distance"},
          "table": {"columns": ["distance", "maximum likelihood", "MWPM", "union-find", "MWPM ops (model)", "union-find ops"],
                    "rows": [[d, r["ml"], r["mwpm"], r["union_find"], r["ops"]["mwpm"], r["ops"]["union_find"]] for d, r in rows.items()],
                    "fmt": ["int", "pct", "pct", "pct", "int", "int"]},
          "model_limits": "Code-capacity model: independent X errors on data qubits, perfect syndrome measurement, exact enumeration over every syndrome "
                          "(distance 3 and 5 only). The operation counts are a model of textbook implementations (union-find as implemented here; MWPM as "
                          "Dijkstra searches plus a blossom on the defects), not a measurement: PyMatching's sparse blossom is much faster in practice. "
                          "Do not carry these numbers over to circuit-level noise."}
    return ui, outs, {"winning_keys": sorted(k for k, o in outs.items() if o["success"])}


# ------------------------------------------------------------------------------------------------ C10 ambiguous syndrome
def _kernel(n_det: int, edges) -> np.ndarray:
    H = np.zeros((n_det, len(edges)), dtype=np.uint8)
    for i, e in enumerate(edges):
        H[e.u, i] ^= 1
        if e.v is not None:
            H[e.v, i] ^= 1
    A, piv, r = H.copy(), [], 0
    for c in range(A.shape[1]):
        j = next((i for i in range(r, A.shape[0]) if A[i, c]), None)
        if j is None:
            continue
        A[[r, j]] = A[[j, r]]
        for i in range(A.shape[0]):
            if i != r and A[i, c]:
                A[i] ^= A[r]
        piv.append(c)
        r += 1
    basis = []
    for f in (c for c in range(A.shape[1]) if c not in piv):
        v = np.zeros(A.shape[1], dtype=np.uint8)
        v[f] = 1
        for i, pc in enumerate(piv):
            if A[i, f]:
                v[pc] = 1
        basis.append(v)
    return np.array(basis)


def ambiguity_analysis(d: int, p: float, syndrome: int) -> dict:
    """Every error consistent with ``syndrome`` (exact: the MWPM correction times every syndrome-free operator), split by logical class."""
    import pymatching
    edges, remap = de.graph(d, p)
    n = len(remap)
    syn = np.array([(syndrome >> i) & 1 for i in range(n)], dtype=np.uint8)
    mt = pymatching.Matching()
    for e in edges:
        kw = dict(fault_ids={e.id}, weight=e.weight, error_probability=p, merge_strategy="smallest-weight")
        mt.add_boundary_edge(e.u, **kw) if e.v is None else mt.add_edge(e.u, e.v, **kw)
    light = np.zeros(len(edges), dtype=np.uint8)
    pairs = mt.decode_to_edges_array(syn)
    for a, b in pairs:
        a, b = int(a), int(b)
        e = next(x for x in edges if {x.u, -1 if x.v is None else x.v} == {a, b})
        light[e.id] ^= 1
    K = _kernel(n, edges)
    obs = np.array([e.obs for e in edges], dtype=np.uint8)
    ratio = p / (1 - p)
    hist: dict[int, dict[int, int]] = {0: {}, 1: {}}
    prob = {0: 0.0, 1: 0.0}
    best: dict[int, tuple[int, np.ndarray]] = {}
    base_cls = int(light @ obs % 2)
    for mask in range(1 << len(K)):
        v = light.copy()
        for i in range(len(K)):
            if mask >> i & 1:
                v ^= K[i]
        w, cls = int(v.sum()), int(v @ obs % 2)
        hist[cls][w] = hist[cls].get(w, 0) + 1
        prob[cls] += ratio ** w
        if cls not in best or w < best[cls][0]:
            best[cls] = (w, v.copy())
    z = prob[0] + prob[1]
    post = {c: prob[c] / z for c in (0, 1)}
    return {"distance": d, "p": p, "events": [int(i) for i in np.flatnonzero(syn)], "posterior": post, "histogram": hist, "n_errors": 1 << len(K),
            "lightest_class": base_cls, "corrections": {c: [int(i) for i in np.flatnonzero(best[c][1])] for c in (0, 1)},
            "weights": {c: best[c][0] for c in (0, 1)}}


def build_ambiguity(m: dict, cfg: dict, size: dict):
    from ..correction.manual import code_capacity_edge_qubits, code_capacity_graph
    from ..correction.surface import geometry
    d, p = cfg["d"], cfg["p"]
    a = ambiguity_analysis(d, p, cfg["syndrome"])
    edges, remap = de.graph(d, p)
    inv = {v: k for k, v in remap.items()}
    lc, oc = a["lightest_class"], 1 - a["lightest_class"]
    coords, cc_edges, _ = code_capacity_graph(d, p)
    inst = {"distance": d, "rounds": 1, "p": p, "noise": "code_capacity", "nodes": {str(k): v for k, v in coords.items()},
            "edges": [{"id": e.id, "u": e.u, "v": e.v, "p": e.p, "weight": e.weight, "obs": e.obs} for e in cc_edges],
            "events": sorted(inv[i] for i in a["events"])}
    opts = {"single_error": (lc, f"Apply the lightest error ({a['weights'][lc]} flips) - what minimum-weight matching does"),
            "likely_class": (oc if a["posterior"][oc] > a["posterior"][lc] else lc, "Apply the correction of the most likely logical class")}
    outs = {}
    for key, (cls, label) in opts.items():
        ps = a["posterior"][cls]
        conds = [cond("class", "Choose the logical class that is more likely to be right", ps >= max(a["posterior"].values()) - 1e-12,
                      f"yours is right with probability {100 * ps:.1f}%")]
        comps = [Component("probability the logical qubit survives", ps, ps, 1.0, "exact")]
        wa, wb = a["weights"][lc], a["weights"][oc]
        na, nb = a["histogram"][lc].get(wa, 0), a["histogram"][oc].get(wb, 0)
        expl = {"plain": (f"Your correction is right with probability {100 * ps:.1f}%. The lightest explanation has {wa} flips, but only {na} error"
                          f"{'s' if na != 1 else ''} of that weight belong to its class; the other class has {nb} errors of weight {wb}. One error with "
                          f"one flip fewer is about {(1 - p) / p:.0f} times more likely, but {nb} of them outweigh {na}."),
                "scientific": "Different errors that differ by a stabilizer have the same effect; what matters is the total probability of each logical class "
                              "(degeneracy). Minimum-weight matching picks the single most likely error, which is not always in the most likely class.",
                "math": r"$P(\text{class } c\mid s)\propto\sum_{E\in c,\ \sigma(E)=s}\left(\frac{p}{1-p}\right)^{|E|}$, summed exactly over all "
                        rf"${a['n_errors']}$ errors with this syndrome.",
                "refs": ["research/06_surface_code_decoders.md"]}
        outs[key] = _out(key, {"decision": key}, [
            {"label": "probability this correction is right", "value": ps, "fmt": "pct"},
            {"label": "flips in the applied correction", "value": a["weights"][cls], "fmt": "int"}], conds, comps, expl, {}, "exact_numerical")
    ui = {"question": "Every circle marked below is part of one of two corrections that silence the same alarms. Which one do you apply?",
          "dims": _dims({"decision": [(k, v[1]) for k, v in opts.items()]}), "dim_labels": {"decision": "Your decision"},
          "lattice": {"instance": inst, "geometry": geometry(d), "data_coords": {str(k): v["xy"] for k, v in code_capacity_edge_qubits(d).items()},
                      "corrections": {"single_error": a["corrections"][lc], "likely_class": a["corrections"][opts["likely_class"][0]]}},
          "ambiguity": {"posterior": {str(k): v for k, v in a["posterior"].items()}, "lightest_class": lc,
                        "histogram": {str(c): {str(w): n for w, n in sorted(h.items())} for c, h in a["histogram"].items()}},
          "model_limits": "Code-capacity model (independent X errors with equal probability, perfect measurements), distance 5, one syndrome. "
                          "Such syndromes are rare: averaged over all syndromes, matching is within 0.1% of the optimum at this noise level. Not a statement "
                          "about circuit-level noise."}
    return ui, outs, {"winning_keys": sorted(k for k, o in outs.items() if o["success"])}


# ------------------------------------------------------------------------------------------------ C11 correlated matching
def build_correlated(m: dict, cfg: dict, size: dict):
    import pymatching
    import stim
    p, target, shots = cfg["p"], cfg["target_pl"], cfg["shots"][size["profile"]]
    rows = {}
    for d in cfg["distances"]:
        c = stim.Circuit.generated("surface_code:rotated_memory_z", distance=d, rounds=d, after_clifford_depolarization=p,
                                   before_round_data_depolarization=p, before_measure_flip_probability=p, after_reset_flip_probability=p)
        dem = c.detector_error_model(decompose_errors=True)
        n_dec = sum(1 for i in dem.flattened() if i.type == "error" and any(t.is_separator() for t in i.targets_copy()))
        det, obs = c.compile_detector_sampler(seed=cfg["seed"] + d).sample(shots, separate_observables=True)
        for dec in ("standard", "correlated"):
            corr = dec == "correlated"
            mt = pymatching.Matching.from_detector_error_model(dem, enable_correlations=corr)
            t0 = time.perf_counter()
            pred = mt.decode_batch(det, enable_correlations=corr)
            us = 1e6 * (time.perf_counter() - t0) / shots
            f = int((pred[:, 0] != obs[:, 0]).sum())
            lo, hi = wilson_interval(f, shots)
            rows[(dec, d)] = {"failures": f, "shots": shots, "p_logical": f / shots, "wilson95": [lo, hi], "decode_us_per_shot": us,
                              "decomposed_mechanisms": n_dec, "physical_qubits": 2 * d * d - 1}
    outs = {}
    for (dec, d), r in rows.items():
        units = {"physical_qubits": r["physical_qubits"]} | ({"calibration_refresh": cfg["characterization_refresh"]} if dec == "correlated" else {})
        conds = [cond("budget", f"Within the {cfg['qubit_budget']}-qubit budget", r["physical_qubits"] <= cfg["qubit_budget"], f"yours: {r['physical_qubits']} qubits"),
                 cond("target", rf"Logical failure $p_L\le {100 * target:g}\%$ (95% upper bound)", r["wilson95"][1] <= target,
                      f"yours: {100 * r['p_logical']:.3f}%, upper bound {100 * r['wilson95'][1]:.3f}%")]
        comps = [Component("logical failure", r["p_logical"], lower_better(r["p_logical"], 0, 2 * target), 0.6, "statistical"),
                 Component("noise characterization", 1.0 if dec == "correlated" else 0.0, 0.0 if dec == "correlated" else 1.0, 0.2, "deterministic rule"),
                 Component("physical qubits", r["physical_qubits"], lower_better(r["physical_qubits"], 0, cfg["qubit_budget"]), 0.2, "exact")]
        expl = {"plain": (f"{'Correlated' if dec == 'correlated' else 'Standard'} matching at distance {d}: {r['failures']} logical failures in {shots:,} shots "
                          f"({100 * r['p_logical']:.3f}%)."
                          + (" Paying for a noise model that records which X and Z flips happen together (Y errors) lets the decoder use them." if dec == "correlated" else
                             " The X and Z parts of a Y error are matched as if they were independent.")),
                "scientific": "Stim decomposes every error that flips both X- and Z-type detectors (a Y error, many CNOT faults) into two graphlike parts. Standard "
                              "matching treats the parts as independent edges. Correlated matching (PyMatching 2.4, enable_correlations=True) re-weights the "
                              "second part once the first is in the correction, which is closer to the true error probability.",
                "math": r"Edge weight $w=\ln\frac{1-p}{p}$; for a decomposed mechanism $E=E_X\cup E_Z$, matching $E_X$ lowers the weight of $E_Z$ "
                        r"towards $-\ln P(E_Z\mid E_X)$.",
                "refs": ["research/06_surface_code_decoders.md"]}
        outs[f"{dec}|{d}"] = _out(f"{dec}|{d}", {"decoder": dec, "distance": str(d)}, [
            {"label": "logical failure", "value": r["p_logical"], "fmt": "pct3"}, {"label": "95% interval", "value": r["wilson95"], "fmt": "interval"},
            {"label": "decode time per shot (this machine)", "value": r["decode_us_per_shot"], "fmt": "us"},
            {"label": "decomposed (hyperedge) mechanisms", "value": r["decomposed_mechanisms"], "fmt": "int"}],
            conds, comps, expl, units, "monte_carlo", failures=r["failures"], shots=shots, seed=cfg["seed"] + d)
    ui = {"question": f"Circuit-level depolarizing noise, p = {100 * p:g}% on every gate, reset, measurement and idle step. Standard or correlated matching?",
          "dims": _dims({"decoder": [("standard", "Standard matching"), ("correlated", "Correlated matching (needs a characterised noise model)")],
                         "distance": [(str(d), f"distance {d} ({2 * d * d - 1} qubits)") for d in cfg["distances"]]}),
          "dim_labels": {"decoder": "Decoder", "distance": "Code distance"},
          "model_limits": "Stim's rotated surface-code memory with uniform depolarizing noise, d rounds, the same samples for both decoders. Supported error "
                          "mechanisms: those Stim can decompose into at most graphlike parts (decompose_errors=True); PyMatching's correlated matching needs "
                          "that decomposition and rejects mechanisms without one. Decode times are wall-clock on the build machine and not comparable "
                          "across machines. The characterization cost is a game price, not a model of a real noise-learning experiment."}
    return ui, outs, {"winning_keys": sorted(k for k, o in outs.items() if o["success"])}


CHOICE_BUILDERS = {"twirling": build_twirling, "pec": build_pec, "decoder_duel": build_decoder_duel, "ambiguity": build_ambiguity,
                   "correlated": build_correlated}


def build_choice_mission(m: dict, size: dict):
    cfg = m["config"]
    if cfg["experiment"] == "decoherence":
        from .decoherence import build_decoherence
        return build_decoherence(m, cfg, size)
    if cfg["experiment"] == "correlated_pair":
        from .correlated_pair import build_correlated_pair
        return build_correlated_pair(m, cfg, size)
    return CHOICE_BUILDERS[cfg["experiment"]](m, cfg, size)
