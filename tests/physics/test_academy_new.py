"""A5 Circuit Workshop and A6 Decoherence Control Room: the physics behind the new Academy missions."""

import math

import pytest

from qta6.scenarios.circuit_puzzle import TARGETS, amplitudes, evaluate, fidelity
from qta6.scenarios.decoherence import decoherence_fidelity


@pytest.mark.parametrize("t", [2, 5, 10, 20])
def test_free_evolution_matches_the_closed_form(t):
    T2, s = 100.0, 0.25
    exact = (1 + math.exp(-t / T2) * math.exp(-(s * t) ** 2 / 2)) / 2  # T1 = T2: the coherence decays as exp(-t/T2)
    assert decoherence_fidelity("free", t, 100.0, T2, s, 0.0) == pytest.approx(exact, abs=1e-6)


def test_echo_refocuses_static_dephasing_but_not_markovian_decay():
    t = 20
    hahn = decoherence_fidelity("hahn", t, 100.0, 100.0, 0.25, 0.0)
    assert hahn == pytest.approx((1 + math.exp(-t / 100)) / 2, abs=1e-6)  # only the T2 decay is left
    assert decoherence_fidelity("free", t, 100.0, 100.0, 0.25, 0.0) < 0.51 < hahn
    # with imperfect pulses, more pulses cost fidelity when the noise is static
    assert decoherence_fidelity("cpmg4", t, 100.0, 100.0, 0.25, 0.002) < decoherence_fidelity("hahn", t, 100.0, 100.0, 0.25, 0.002)


def test_bell_targets_and_gate_order():
    r = math.sqrt(0.5)
    flat = [x for a in amplitudes(TARGETS["phi_plus"]["solution"]) for x in a]
    assert flat == pytest.approx([r, 0, 0, 0, 0, 0, r, 0])
    assert fidelity([["cx", 0, 1], ["h", 0]], amplitudes(TARGETS["phi_plus"]["solution"])) == pytest.approx(0.25)  # |+0>: overlap (1/2)^2
    inst = {"target": amplitudes(TARGETS["psi_plus"]["solution"])}
    ok = evaluate(inst, {"solution": TARGETS["psi_plus"]["solution"]}, TARGETS["psi_plus"]["solution"], 3)
    assert ok["success"] and ok["fidelity"] == pytest.approx(1)
    too_long = evaluate(inst, {"solution": TARGETS["psi_plus"]["solution"]}, [["z", 0], ["z", 0]] + TARGETS["psi_plus"]["solution"], 3)
    assert too_long["fidelity"] == pytest.approx(1) and not too_long["success"]  # right state, over the gate budget
    assert not evaluate(inst, {"solution": []}, [["cx", 0, 0]], 3)["valid"]
