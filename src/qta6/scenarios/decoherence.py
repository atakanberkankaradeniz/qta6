"""Decoherence Control Room (A6): hold a qubit in |+> under T1/T2 relaxation and a slow frequency offset, with or without echo pulses.

Every number is a Qiskit Aer density-matrix simulation: thermal relaxation (T1, T2) during the idle segments, a quasi-static frequency offset
delta ~ N(0, sigma^2) applied as an rz rotation and averaged exactly with Gauss-Hermite quadrature, and pi pulses with a small depolarizing
error. The fidelity is P(+) = <+|rho|+>.
"""

from __future__ import annotations

import itertools
import math

import numpy as np

from ..game.scoring import Component, higher_better, lower_better
from .extension_missions import _dims, _out, cond

PULSES = {"free": 0, "hahn": 1, "cpmg4": 4}
NAMES = {"free": "Free evolution (no pulses)", "hahn": "Hahn echo (1 pi pulse)", "cpmg4": "CPMG (4 pi pulses)"}


def decoherence_fidelity(protocol: str, t_us: float, T1: float, T2: float, sigma: float, pulse_error: float, nodes: int | None = None) -> float:
    from qiskit import QuantumCircuit
    from qiskit_aer import AerSimulator
    from qiskit_aer.noise import depolarizing_error, thermal_relaxation_error
    n = PULSES[protocol]
    cuts = [(k - 0.5) / n * t_us for k in range(1, n + 1)] if n else []  # CPMG timing; for n = 1 the Hahn echo at t/2
    edges = [0.0, *cuts, t_us]
    # the integrand oscillates like cos(delta t): enough nodes for sigma * t radians of spread (checked against the closed form in the tests)
    nodes = nodes or int(20 + 8 * math.ceil(sigma * t_us))
    xs, ws = np.polynomial.hermite.hermgauss(nodes)
    circs = []
    for x in xs:
        delta = math.sqrt(2) * sigma * x
        qc = QuantumCircuit(1)
        qc.h(0)
        for i in range(len(edges) - 1):
            dt = edges[i + 1] - edges[i]
            if dt > 0:
                qc.rz(delta * dt, 0)
                qc.append(thermal_relaxation_error(T1, T2, dt).to_instruction(), [0])
            if i < len(edges) - 2:
                qc.x(0)
                qc.append(depolarizing_error(pulse_error, 1).to_instruction(), [0])
        qc.h(0)  # |+> -> |0>: P(+) is the population of |0> (X|+> = |+>, so an odd number of pulses needs no correction)
        qc.save_density_matrix()
        circs.append(qc)
    res = AerSimulator(method="density_matrix").run(circs).result()
    p0 = [float(np.real(res.data(i)["density_matrix"].data[0, 0])) for i in range(len(circs))]
    return float(sum(w * p for w, p in zip(ws, p0)) / math.sqrt(math.pi))


def build_decoherence(m: dict, cfg: dict, size: dict):
    T1, T2, sigma, pe = cfg["T1_us"], cfg["T2_us"], cfg["sigma_rad_per_us"], cfg["pulse_error"]
    outs = {}
    for prot, t in itertools.product(NAMES, cfg["waits_us"]):
        f = decoherence_fidelity(prot, t, T1, T2, sigma, pe)
        pulses = PULSES[prot]
        conds = [cond("hold", rf"Hold the qubit at least {cfg['min_hold_us']} $\mu$s", t >= cfg["min_hold_us"], f"yours: {t} µs"),
                 cond("fidelity", rf"Fidelity with $|+\rangle$ at least {cfg['min_fidelity']}", f >= cfg["min_fidelity"], f"yours: {f:.4f}")]
        comps = [Component("hold time", t, higher_better(t, 0, max(cfg["waits_us"])), 0.4, "exact"),
                 Component("fidelity", f, higher_better(f, 0.5, 1.0), 0.4, "exact"),
                 Component("control pulses", pulses, lower_better(pulses, 0, 4), 0.2, "exact", "every pulse is a gate with its own error")]
        expl = {"plain": (f"After {t} µs the qubit is still in |+> with probability {f:.3f}. "
                          + ("Without pulses, a slow random frequency offset winds the phase away within a few microseconds." if prot == "free" else
                             "The pi pulses reverse the phase winding of the slow frequency offset, so it cancels; only the T1/T2 decay and the pulse errors remain.")),
                "scientific": r"Dephasing has a quasi-static part (a frequency offset $\delta$, constant during one shot but random between shots: $T_2^*$) and a "
                              r"Markovian part ($T_1$, $T_2$). An echo refocuses the static part; it cannot undo the Markovian decay, and each pulse adds its own error.",
                "math": r"Free: $P_+\approx\frac12\left(1+e^{-t/T_2}e^{-\sigma^2t^2/2}\right)$; echo: $P_+\approx\frac12\left(1+e^{-t/T_2}\right)$, minus the pulse errors.",
                "refs": ["research/02_quantum_foundations.md"]}
        outs[f"{prot}|{t}"] = _out(f"{prot}|{t}", {"protocol": prot, "wait": str(t)}, [
            {"label": "fidelity with |+> after the hold", "value": f, "fmt": "x4"}, {"label": "control pulses", "value": pulses, "fmt": "int"}],
            conds, comps, expl, {}, "exact_numerical")
    grid = [1, 2, 4, 6, 8, 10, 14, 20, 26, 32, 40]
    ui = {"question": (f"Keep a qubit in |+> for as long as the computation needs. T1 = {T1:g} µs, T2 = {T2:g} µs, and a slow frequency offset of "
                       f"{sigma:g} rad/µs (rms) gives T2* ≈ {math.sqrt(2) / sigma:.1f} µs. Which control protocol, and how long can you hold?"),
          "dims": _dims({"protocol": list(NAMES.items()), "wait": [(str(t), f"{t} µs") for t in cfg["waits_us"]]}),
          "dim_labels": {"protocol": "Control protocol", "wait": "Hold time"},
          "chart": {"title": "Fidelity with |+> against hold time", "x": "hold time (µs)", "y": "fidelity", "log_y": False,
                    "series": [{"name": NAMES[p], "pts": [[t, decoherence_fidelity(p, t, T1, T2, sigma, pe)] for t in grid]} for p in NAMES],
                    "threshold": {"y": cfg["min_fidelity"], "label": f"target {cfg['min_fidelity']}"}},
          "model_limits": ("One qubit; synthetic but realistic superconducting-qubit parameters, not a measured device. Qiskit Aer density matrices with "
                           "thermal relaxation, a Gaussian quasi-static frequency offset averaged with Gauss-Hermite quadrature (enough nodes for the phase spread) and ideal-timing pi pulses "
                           f"with {100 * pe:g}% depolarizing error. Real devices also have 1/f noise, which makes CPMG better than one echo; that is not modelled here.")}
    return ui, outs, {"winning_keys": sorted(k for k, o in outs.items() if o["success"])}
