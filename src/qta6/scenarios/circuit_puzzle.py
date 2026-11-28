"""Quantum Circuit Puzzle (A5): place gates on two qubits to prepare a target entangled state.

The browser runs a two-qubit statevector simulation of the player's circuit; it is a direct implementation of the gate matrices and is
conformance-tested against Qiskit's ``Statevector`` through the exported ``circuit_vectors`` (random circuits with their exact amplitudes).
Targets and reference solutions are computed here with Qiskit. Qubit order is Qiskit's: amplitude index = q0 + 2 * q1.
"""

from __future__ import annotations

import numpy as np
from qiskit import QuantumCircuit
from qiskit.quantum_info import Statevector

PALETTE = ["h", "x", "z", "s", "cx"]
TARGETS = {
    "phi_plus": {"label": r"$|\Phi^+\rangle=(|00\rangle+|11\rangle)/\sqrt2$", "solution": [["h", 0], ["cx", 0, 1]]},
    "psi_plus": {"label": r"$|\Psi^+\rangle=(|01\rangle+|10\rangle)/\sqrt2$", "solution": [["h", 0], ["cx", 0, 1], ["x", 1]]},
    "phi_minus": {"label": r"$|\Phi^-\rangle=(|00\rangle-|11\rangle)/\sqrt2$", "solution": [["h", 0], ["z", 0], ["cx", 0, 1]]},
}
FIDELITY_GOAL = 0.999


def circuit(gates: list[list]) -> QuantumCircuit:
    qc = QuantumCircuit(2)
    for g in gates:
        name, *qs = g
        if name not in PALETTE or not all(q in (0, 1) for q in qs) or (name == "cx") != (len(qs) == 2) or (name == "cx" and qs[0] == qs[1]):
            raise ValueError(f"invalid gate {g}")
        getattr(qc, name)(*qs)
    return qc


def amplitudes(gates: list[list]) -> list[list[float]]:
    sv = Statevector.from_instruction(circuit(gates)).data
    return [[float(a.real), float(a.imag)] for a in sv]


def fidelity(gates: list[list], target: list[list[float]]) -> float:
    a = np.array([complex(*x) for x in amplitudes(gates)])
    t = np.array([complex(*x) for x in target])
    return float(abs(np.vdot(t, a)) ** 2)


def evaluate(instance: dict, ref: dict, gates: list[list], max_gates: int) -> dict:
    """Live evaluation of a submitted circuit (Python reference; the browser computes the same with its conformance-tested simulator)."""
    try:
        f = fidelity(gates, instance["target"])
        valid = True
    except ValueError:
        f, valid = 0.0, False
    n = len(gates)
    ok = valid and f >= FIDELITY_GOAL and n <= max_gates
    return {"valid": valid, "fidelity": f, "gates_used": n, "reference_gates": len(ref["solution"]), "success": ok,
            "probabilities": [a * a + b * b for a, b in amplitudes(gates)] if valid else None}


def build_circuit_mission(m: dict, size: dict):
    cfg = m["config"]
    insts, refs = [], []
    for i, name in enumerate(cfg["targets"]):
        t = TARGETS[name]
        target = amplitudes(t["solution"])
        insts.append({"id": f"i{i + 1}", "target_name": name, "label": t["label"], "target": target, "required": True})
        refs.append({"id": f"i{i + 1}", "solution": t["solution"]})
    rng = np.random.default_rng(cfg.get("vector_seed", 9))
    vectors = []
    for _ in range(40):
        gates = []
        for _g in range(int(rng.integers(1, 7))):
            name = PALETTE[int(rng.integers(len(PALETTE)))]
            gates.append(["cx", *[int(x) for x in rng.permutation(2)]] if name == "cx" else [name, int(rng.integers(2))])
        vectors.append({"gates": gates, "amplitudes": amplitudes(gates)})
    ui = {"qubits": 2, "slots": cfg["slots"], "max_gates": cfg["max_gates"], "palette": PALETTE, "instances": insts,
          "fidelity_goal": FIDELITY_GOAL, "model": "Exact two-qubit statevector simulation of ideal gates (no noise): the puzzle is about what the gates do."}
    return ui, {}, {"instances": refs, "circuit_vectors": vectors}
