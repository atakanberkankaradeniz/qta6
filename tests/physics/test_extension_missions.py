"""The five missions built on the scientific extensions teach what they claim (checked on the exported campaign data)."""

import math

import pytest

from qta6.export.campaign import load_campaign
from qta6.scenarios.extension_missions import ambiguity_analysis


@pytest.fixture(scope="module")
def M():
    return {m["id"]: m for m in load_campaign()["missions"]}


def metric(o, label):
    return next(x["value"] for x in o["metrics"] if x["label"].startswith(label))


def test_m7_coherent_errors_grow_quadratically_and_twirling_linearly(M):
    o = M["M7"]["outcomes"]
    th = M["M7"]["config_public"]["theta"]
    for L in M["M7"]["config_public"]["depths"]:
        assert metric(o[f"off|{L}"], "flip") == pytest.approx(math.sin(L * th / 2) ** 2, abs=1e-12)
        assert metric(o[f"on|{L}"], "flip") == pytest.approx((1 - (1 - 2 * math.sin(th / 2) ** 2) ** L) / 2, abs=1e-12)
    assert all(not o[k]["success"] for k in o if k.startswith("off|"))  # without twirling the target is out of reach
    assert M["M7"]["reference"]["winning_keys"] and all(k.startswith("on|") for k in M["M7"]["reference"]["winning_keys"])


def test_m8_pec_is_unbiased_with_the_right_model_and_needs_shots(M):
    o = M["M8"]["outcomes"]
    assert abs(metric(o["pec|16000"], "bias")) < 0.01 and abs(metric(o["pec_stale|16000"], "bias")) > 0.05
    assert metric(o["pec|1000"], "MSE") > metric(o["pec|16000"], "MSE")
    assert not o["pec|1000"]["success"] and o["pec|16000"]["success"]
    assert all(not o[k]["success"] for k in o if not k.startswith("pec|"))


def test_c9_maximum_likelihood_bounds_both_decoders(M):
    for k, o in M["C9"]["outcomes"].items():
        assert metric(o, "best possible") <= metric(o, "logical failure") + 1e-12, k
    assert metric(M["C9"]["outcomes"]["union_find|5"], "operations") < metric(M["C9"]["outcomes"]["mwpm|5"], "operations")


def test_c10_the_lightest_error_is_in_the_less_likely_class():
    a = ambiguity_analysis(5, 0.1, 637)
    assert sum(a["posterior"].values()) == pytest.approx(1)
    assert a["posterior"][a["lightest_class"]] < 0.5 < a["posterior"][1 - a["lightest_class"]]
    assert a["weights"][a["lightest_class"]] < a["weights"][1 - a["lightest_class"]]
    assert sum(a["histogram"][0].values()) == sum(a["histogram"][1].values()) == a["n_errors"] // 2


def test_c11_correlated_matching_beats_standard_matching_on_the_same_samples(M):
    o = M["C11"]["outcomes"]
    for d in (3, 5):
        assert o[f"correlated|{d}"]["failures"] < o[f"standard|{d}"]["failures"]
        assert o[f"correlated|{d}"]["shots"] == o[f"standard|{d}"]["shots"]
    assert o["correlated|5"]["success"] and not o["standard|5"]["success"]
