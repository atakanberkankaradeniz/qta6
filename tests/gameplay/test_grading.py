"""Mission success is a gate and efficiency is ranked only among passing plans (qta6.game.grading)."""

from __future__ import annotations

import pytest

from qta6.export.campaign import load_campaign
from qta6.game.engine import finalize_decoding
from qta6.game.grading import PASS_FLOOR, grade_table, pass_score


@pytest.fixture(scope="module")
def data():
    return load_campaign()


def test_no_failed_plan_outscores_a_passing_plan(data):
    for m in data["missions"]:
        graded = [o for o in m["outcomes"].values() if o.get("feasible") is not False and o.get("score") is not None]
        fails = [o["score"] for o in graded if not o["success"]]
        passes = [o["score"] for o in graded if o["success"]]
        assert all(s == 0.0 for s in fails), m["id"]
        assert all(PASS_FLOOR <= s <= 100.0 for s in passes), m["id"]
        if passes:
            assert max(passes) == 100.0, m["id"]  # the best passing plan defines efficiency 1


def test_c6_distance_three_no_longer_beats_the_only_passing_distance(data):
    c6 = next(m for m in data["missions"] if m["id"] == "C6")
    o = c6["outcomes"]
    assert not o["3"]["success"] and o["5"]["success"] and not o["7"]["success"]
    assert o["5"]["score"] > o["3"]["score"] and o["5"]["score"] > o["7"]["score"]
    assert o["3"]["quality"] > o["5"]["quality"]  # the old weighted score did prefer d=3: that is the inversion this rule removes
    v = o["3"]["explanation"]["verdict"]
    assert "Logical failure" in v and "physical qubits 17 of 60" in v and "savings never make up" in v
    assert [c for c in o["3"]["conditions"] if c["id"] == "target"][0]["value"].startswith("yours: p_L =")


def test_failed_attempts_report_missed_goals_and_resource_use(data):
    for m in data["missions"]:
        for o in m["outcomes"].values():
            if o.get("feasible") is False or o.get("score") is None or o["success"]:
                continue
            assert o["goals"]["met"] < o["goals"]["total"], m["id"]
            assert o["explanation"]["verdict"].startswith("Goal missed"), m["id"]
            assert isinstance(o["resource_use"], list)


def test_grade_table_rule():
    outs = {"cheap_fail": {"success": False, "score": 90.0, "conditions": [{"id": "target", "text": "t", "met": False, "value": "yours: 1"}],
                           "units": {"shots": 10}},
            "pass_a": {"success": True, "score": 50.0, "conditions": [{"id": "target", "text": "t", "met": True}], "units": {"shots": 100}},
            "pass_b": {"success": True, "score": 80.0, "conditions": [{"id": "target", "text": "t", "met": True}], "units": {"shots": 200}}}
    summary = grade_table(outs, {"shots": 1000}, 50, lambda u: 0.002 * u.get("shots", 0))
    assert summary["passing_plans"] == 2 and summary["best_passing_quality"] == 80.0
    assert outs["cheap_fail"]["score"] == 0.0 and outs["cheap_fail"]["quality"] == 90.0
    assert outs["pass_b"]["score"] == 100.0 and outs["pass_a"]["score"] == pass_score(50 / 80) == 85.0
    assert "cheaper than every passing plan" in outs["cheap_fail"]["explanation"]["verdict"]
    # idempotent: grading the graded table again changes nothing
    before = {k: dict(v) for k, v in outs.items()}
    grade_table(outs, {"shots": 1000}, 50, lambda u: 0.002 * u.get("shots", 0))
    assert {k: v["score"] for k, v in outs.items()} == {k: v["score"] for k, v in before.items()}


def test_live_decoding_scores_follow_the_same_gate():
    fail = finalize_decoding({"valid": True, "clears_syndrome": True, "logically_correct": False, "path_cost": 1.0, "mwpm_cost": 2.0}, "decode")
    assert fail["success"] is False and fail["score"] == 0.0 and fail["efficiency"] is None
    ok = finalize_decoding({"valid": True, "clears_syndrome": True, "logically_correct": True, "path_cost": 4.0, "mwpm_cost": 2.0}, "decode")
    assert ok["success"] and ok["efficiency"] == 0.5 and ok["score"] == 80.0
    best = finalize_decoding({"valid": True, "clears_syndrome": True, "logically_correct": True, "path_cost": 2.0, "mwpm_cost": 2.0}, "decode")
    assert best["score"] == 100.0
