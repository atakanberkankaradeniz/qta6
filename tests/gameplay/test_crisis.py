"""Crisis management mode: rules, the exact solver, and the exported data the browser replays."""

import json

import pytest

from qta6.export.campaign import DEFAULT_OUT
from qta6.game import crisis as rules


@pytest.fixture(scope="module")
def data():
    return json.loads((DEFAULT_OUT.parent / "crisis.json").read_text())


def test_the_crisis_can_be_won_but_not_by_maxing_everything(data):
    assert data["solver"]["max_operational"] >= data["win"]["min_operational"]
    st, log = rules.replay(data, data["solver"]["plan"])
    assert st["operational"] == data["solver"]["max_operational"] and st["credits"] >= 0
    greedy = {"calibrate": True, "sentinels": 3, "mitigation": "zne_readout|6000", "distance": 5}
    assert rules.check_plan(data, rules.start(data), greedy)  # the "everything at maximum" plan is refused by the shared pools


def test_resources_couple_the_districts(data):
    s = rules.start(data)
    # a distance-5 memory leaves room for only two sentinels in the qubit pool
    assert rules.check_plan(data, s, {"calibrate": False, "sentinels": 2, "mitigation": "readout|2000", "distance": 5}) is None
    assert "qubits" in rules.check_plan(data, s, {"calibrate": False, "sentinels": 3, "mitigation": "readout|2000", "distance": 5})


def test_a_stale_calibration_costs_mitigation_accuracy_later(data):
    m = data["mitigation"]
    for r in range(1, len(data["rounds"])):
        assert m[f"{r}|0|readout|4000"]["mse_ratio"] > m[f"{r}|{r}|readout|4000"]["mse_ratio"]  # drift since the calibration hurts
    assert m["3|0|readout|2000"]["mse_ratio"] > data["targets"]["mse_ratio"] >= m["3|3|readout|2000"]["mse_ratio"]


def test_noise_drifts_and_the_estimates_lag_behind(data):
    f = [r["detection"]["1"]["fidelity"] for r in data["rounds"]]
    assert all(a > b for a, b in zip(f, f[1:]))
    plan = {"calibrate": False, "sentinels": 1, "mitigation": "readout|2000", "distance": 3}
    assert rules.estimates(data, 0, plan)["detection"]["fidelity"] == data["rounds"][0]["detection"]["1"]["fidelity"]


def test_exported_vectors_replay_identically(data):
    assert len(data["vectors"]) >= 10
    for v in data["vectors"]:
        st = rules.start(data)
        for step in v["steps"]:
            st, res = rules.play_round(data, st, step["plan"])
            assert res["n_operational"] == step["result"]["n_operational"] and res["credits"] == pytest.approx(step["result"]["credits"])
        assert st["operational"] == v["final"]["operational"] and st["credits"] == pytest.approx(v["final"]["credits"])
