"""Verified mission variants: every shipped variant is solvable through the real state machine, fits the budget and shows its lesson."""

from __future__ import annotations

import json

import pytest

from qta6.export.campaign import apply_variant, load_campaign
from qta6.game.engine import Progress
from qta6.game.solvability import mission_issues, play_to_win
from qta6.scenarios.variants import CANDIDATES, N_VARIANTS


@pytest.fixture(scope="module")
def data():
    return load_campaign(with_variants=True)


def _with(data, mission):
    return dict(data, missions=[mission if m["id"] == mission["id"] else m for m in data["missions"]])


def test_every_listed_mission_ships_the_full_set_of_variants(data):
    have = {m["id"]: len(m.get("variants", [])) for m in data["missions"]}
    for mid in CANDIDATES:
        assert have[mid] == N_VARIANTS, (mid, have[mid], data["generator"]["variants"].get(mid))
    assert sum(have.values()) >= 5 * len(CANDIDATES)


def test_every_variant_is_won_through_the_state_machine(data):
    done = Progress({m["id"]: {"best_score": 60.0, "attempts": 1} for m in data["missions"]})
    n = 0
    for m in data["missions"]:
        for v in m.get("variants", []):
            mv = apply_variant(m, v)
            assert not mission_issues(mv), (m["id"], v["id"])
            g, _ = play_to_win(_with(data, mv), m["id"], Progress(dict(done.completed)))
            assert g.state.value == "mission_success", (m["id"], v["id"])
            n += 1
    assert n >= 5 * len(CANDIDATES)


def test_variants_differ_from_the_original_and_from_each_other(data):
    for m in data["missions"]:
        vs = m.get("variants", [])
        if not vs:
            continue
        payloads = [json.dumps([m["ui"], m["outcomes"]], sort_keys=True, default=str)] + [json.dumps([v["ui"], v["outcomes"]], sort_keys=True, default=str) for v in vs]
        if m["kind"] in ("decoding", "diagnosis"):
            payloads = [json.dumps(m["ui"], sort_keys=True)] + [json.dumps(v["ui"], sort_keys=True) for v in vs]
        assert len(set(payloads)) == len(payloads), m["id"]


def test_each_variant_records_the_lesson_it_was_checked_for(data):
    for m in data["missions"]:
        for v in m.get("variants", []):
            lesson, _ = CANDIDATES[m["id"]]
            ok, why = lesson(apply_variant(m, v))
            assert ok and v["lesson"] == why, (m["id"], v["id"])


def test_variant_index_in_the_main_file_matches_the_district_files(data):
    for m in data["missions"]:
        if "variants_index" in m:
            assert [i["id"] for i in m["variants_index"]] == [v["id"] for v in m["variants"]]
            assert m["variants_file"] == f"data/variants/{m['district']}.json"
