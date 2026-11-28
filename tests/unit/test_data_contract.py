"""The typed data contract: models accept the shipped data, reject broken data, and the generated files are current."""

import copy
import json
import re
import subprocess
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

from qta6 import __version__
from qta6.export.campaign import load_campaign
from qta6.export.models import validate_campaign

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def data():
    return load_campaign()


def test_shipped_campaign_matches_the_models(data):
    validate_campaign(data)


@pytest.mark.parametrize("breakage, where", [
    (lambda d: d["missions"][0]["ui"].pop("shots"), "shots"),                                     # missing ui field
    (lambda d: d["missions"][0]["ui"].__setitem__("shot", [1]), "shot"),                            # unknown (misspelt) ui field
    (lambda d: next(iter(d["missions"][0]["outcomes"].values())).__setitem__("success", "yes"), "success"),  # wrong type
    (lambda d: d["missions"][0].__setitem__("kind", "teleport"), "teleport"),                     # unknown kind
])
def test_broken_data_is_rejected_with_its_location(data, breakage, where):
    d = copy.deepcopy(data)
    breakage(d)
    with pytest.raises(ValidationError) as e:
        validate_campaign(d)
    assert where in str(e.value)


def test_generated_schema_and_typescript_are_up_to_date():
    r = subprocess.run([sys.executable, str(ROOT / "scripts" / "generate_ts_types.py"), "--check"], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    ts = (ROOT / "frontend" / "src" / "generated" / "campaign.ts").read_text(encoding="utf-8")
    for kind in ("ExperimentMission", "DetectionOutcome", "ChoiceOutcome", "DecodingUi", "Infeasible"):
        assert f"export type {kind} =" in ts


def test_check_mode_detects_a_stale_file(tmp_path, monkeypatch):
    sys.path.insert(0, str(ROOT / "scripts"))
    import generate_ts_types as g
    monkeypatch.setattr(g, "OUT_TS", tmp_path / "campaign.ts")
    (tmp_path / "campaign.ts").write_text("// stale\n", encoding="utf-8")
    assert g.main(["--check"]) == 1


def test_versions_and_licence_statements_agree():
    py = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    pkg = json.loads((ROOT / "frontend" / "package.json").read_text(encoding="utf-8"))
    assert re.search(r'^version = "([^"]+)"', py, re.M).group(1) == __version__ == pkg["version"] == "1.0.0"
    assert not re.search(r"^license\s*=", py, re.M)  # the owner has not chosen a licence: none is declared
    assert "QTA6-v1.0-static" in (ROOT / "scripts" / "make_release.py").read_text(encoding="utf-8")
