"""Blind Diagnosis (N1), the fourth Bell state and measurement bases (A5), and correlated pair errors (C12)."""

from __future__ import annotations

import itertools
import json
from pathlib import Path

import numpy as np
import pytest
import stim
from qiskit.quantum_info import SparsePauliOp, Statevector

from qta6.game.missions import MISSION_BY_ID
from qta6.scenarios import blind_diagnosis as bd
from qta6.scenarios import circuit_puzzle as cp
from qta6.scenarios import correlated_pair as cpair
from qta6.scenarios.build import PROFILE_SIZES

DATA = json.loads((Path(__file__).resolve().parents[2] / "frontend" / "public" / "data" / "campaign.json").read_text())
M = {m["id"]: m for m in DATA["missions"]}


# ------------------------------------------------------------------------------------------------ N1 Blind Diagnosis
def test_three_incidents_one_per_subsystem():
    assert sorted(c["dominant"] for c in bd.CASES) == ["core", "memory", "sensor"]
    assert [c["id"] for c in M["N1"]["reference"]["blind_cases"]] == [c["id"] for c in bd.CASES]


@pytest.mark.parametrize("case", bd.CASES, ids=lambda c: c["id"])
def test_every_incident_is_solvable_with_two_measurements(case):
    res = next(c for c in M["N1"]["ui"]["blind"]["cases"] if c["id"] == case["id"])["results"]
    assert bd.verify_case(case, res) == []
    for pair in itertools.combinations([m["id"] for m in bd.MEASUREMENTS], 2):
        assert bd.consistent(res, list(pair)) == [case["dominant"]]
    # one measurement is not always enough: a healthy reading leaves two candidates
    healthy = [m["id"] for m in bd.MEASUREMENTS if m["subsystem"] != case["dominant"]]
    assert len(bd.consistent(res, [healthy[0]])) == 2


@pytest.mark.parametrize("case", bd.CASES, ids=lambda c: c["id"])
def test_exported_readings_are_the_engine_s(case):
    exported = next(c for c in M["N1"]["ui"]["blind"]["cases"] if c["id"] == case["id"])["results"]
    fresh = bd.measure_case(case)
    assert fresh["core_benchmark"]["value"] == pytest.approx(exported["core_benchmark"]["value"], abs=1e-12)  # exact density matrix
    assert fresh["readout_calibration"]["counts"] == exported["readout_calibration"]["counts"]  # seeded numpy sampling
    f, n = exported["memory_test"]["counts"]  # Stim sampling: platform-dependent bit stream, so a statistical comparison
    assert abs(fresh["memory_test"]["counts"][0] - f) <= 5 * np.sqrt(max(f, 25)) and fresh["memory_test"]["counts"][1] == n
    for k in fresh:
        assert fresh[k]["status"] == exported[k]["status"]


def test_the_answer_is_not_in_the_player_facing_case_text():
    for c in M["N1"]["ui"]["blind"]["cases"]:
        text = " ".join([c["title"], *c["symptoms"]]).lower()
        for word in ("core", "sensor", "readout", "memory", "logical", "fidelity"):
            assert word not in text, (c["id"], word)
    assert M["N1"]["ui"]["blind"]["max_measurements"] == 2


# ------------------------------------------------------------------------------------------------ A5 fourth Bell state, ZZ / XX
def test_bell_parities_from_qiskit():
    for name, sol in ((k, v["solution"]) for k, v in cp.TARGETS.items()):
        sv = Statevector.from_instruction(cp.circuit(sol))
        zz, xx = (float(sv.expectation_value(SparsePauliOp(p)).real) for p in ("ZZ", "XX"))
        assert (round(zz), round(xx)) == cp.BELL_PARITIES[name]
    a5 = M["A5"]
    got = {i["target_name"]: tuple(round(r["parities"][b]) for b in ("zz", "xx")) for i, r in zip(a5["ui"]["instances"], a5["reference"]["instances"])}
    assert got == {"phi_plus": (1, 1), "phi_minus": (1, -1), "psi_plus": (-1, 1), "psi_minus": (-1, -1)}


def test_gate_limits_per_target():
    limits = {i["target_name"]: i["max_gates"] for i in M["A5"]["ui"]["instances"]}
    assert limits == {"phi_plus": 3, "psi_plus": 3, "phi_minus": 3, "psi_minus": 4}
    for name, t in cp.TARGETS.items():
        need = cp.min_gates(cp.amplitudes(t["solution"]))
        assert need is not None and need <= limits[name] and len(t["solution"]) <= limits[name]
    assert cp.min_gates(cp.amplitudes(cp.TARGETS["psi_minus"]["solution"])) == 4  # no 3-gate circuit of the palette reaches |Psi->


def test_phi_plus_and_phi_minus_differ_only_in_the_x_basis():
    def probs(gates, basis):
        sv = Statevector.from_instruction(cp.circuit(gates + ([["h", 0], ["h", 1]] if basis == "xx" else [])))
        return np.round(sv.probabilities(), 12)
    pp, pm = cp.TARGETS["phi_plus"]["solution"], cp.TARGETS["phi_minus"]["solution"]
    assert np.allclose(probs(pp, "zz"), probs(pm, "zz"))
    assert np.allclose(probs(pp, "xx"), [0.5, 0, 0, 0.5]) and np.allclose(probs(pm, "xx"), [0, 0.5, 0.5, 0])


def test_circuit_vectors_carry_qiskit_parities():
    for v in DATA["circuit_vectors"]:
        assert v["parities"] == pytest.approx(cp.parities(v["gates"]), abs=1e-12)


# ------------------------------------------------------------------------------------------------ C12 correlated pair errors
CFG = MISSION_BY_ID["C12"]["config"]


def test_pair_marginals_exact():
    p = CFG["p"]
    c = cpair.code()
    for model in ("independent", "correlated"):
        mech = cpair.mechanisms(c, model, p, CFG["p_bg"])
        assert len(mech) == (9 if model == "independent" else 8)
    assert cpair.pair_marginals("independent", p) == {"single": p, "both": p * p}
    assert cpair.pair_marginals("correlated", p) == {"single": p, "both": p}


@pytest.mark.parametrize("kind", ["independent", "correlated"])
def test_pair_marginals_sampled(kind):
    """Stim samples of the device's data qubits: each pair qubit flips with p on both devices; both together with p^2 or p."""
    c, p, n = cpair.code(), CFG["p"], 200_000
    circ = cpair.device_circuit(c, kind, p, CFG["p_bg"])
    raw = stim.Circuit()
    for inst in circ:
        if inst.name == "MPP":
            break
        raw.append(inst)
    raw.append("M", list(cpair.PAIR))
    s = raw.compile_sampler(seed=5).sample(n)
    a, b = s[:, 0], s[:, 1]
    tol = lambda q: 5 * np.sqrt(q * (1 - q) / n)  # noqa: E731
    assert abs(a.mean() - p) < tol(p) and abs(b.mean() - p) < tol(p)
    both = p * p if kind == "independent" else p
    assert abs((a & b).mean() - both) < tol(both) + 1e-4
    if kind == "correlated":
        assert (a != b).sum() == 0


def test_pair_error_mimics_a_single_flip_and_completes_a_logical():
    c = cpair.code()
    det = {q: {d for d, qs in c["checks"].items() if q in qs} for q in c["data"]}
    a, b = cpair.PAIR
    assert det[a] ^ det[b] == det[cpair.PARTNER]
    assert sum(q in c["logical_z"] for q in (a, b, cpair.PARTNER)) % 2 == 1


def test_shown_statistics_separate_the_devices_and_single_rates_do_not():
    ref = M["C12"]["reference"]
    assert {"S0", "S0+S1"} <= set(ref["separating_statistics"])
    assert "S1" not in ref["separating_statistics"]
    winners = M["C12"]["reference"]["winning_keys"]
    assert winners and all(k.startswith(ref["correlated_device"] + "|") and k.endswith("|correlated") for k in winners)


def test_decoder_comparison_is_reproduced_from_the_simulation():
    _, outs, ref = cpair.build_correlated_pair(MISSION_BY_ID["C12"], CFG, PROFILE_SIZES["standard"])
    exported = M["C12"]["reference"]["decoder_results"]
    # Stim's sampler is seeded but its bit stream depends on the platform (SIMD width): compare counts statistically, not bit for bit
    assert ref["decoder_results"].keys() == exported.keys()
    for k, x in exported.items():
        y = ref["decoder_results"][k]
        assert x["shots"] == y["shots"] and abs(x["failures"] - y["failures"]) <= 5 * np.sqrt(max(x["failures"], 25)), k
    corr = M["C12"]["reference"]["correlated_device"]
    ind = next(d for d in CFG["devices"] if d != corr)
    r = exported
    # the decoder that knows the pair wins on the correlated device and loses on the independent one (95 % intervals disjoint)
    assert r[f"{corr}|correlated"]["wilson95"][1] < r[f"{corr}|independent"]["wilson95"][0]
    assert r[f"{ind}|independent"]["wilson95"][1] < r[f"{ind}|correlated"]["wilson95"][0]
    o = next(iter(M["C12"]["outcomes"].values()))
    assert {row[0] + "|" + row[1] for row in o["comparison"]["rows"]} == {f"device {d}|{x}" for d in CFG["devices"] for x in ("independent", "pair-aware")}


def test_ml_tables_are_minimum_error_for_their_model():
    c = cpair.code()
    for model in ("independent", "correlated"):
        mech = cpair.mechanisms(c, model, CFG["p"], CFG["p_bg"])
        tab = cpair.ml_table(mech, len(c["checks"]))
        a, b = cpair.PAIR
        s = sum(1 << d for d, qs in c["checks"].items() if (a in qs) ^ (b in qs))
        # the pair's syndrome: the independent model reads it as a single flip (logical flip predicted), the correlated one as the pair (none)
        assert tab[s] == (1 if model == "independent" else 0)
