"""scripts/compare_results.py --benchmarks-only: protects the legacy benchmark files, excludes the campaign data, never skips a missing file."""

import json
import shutil
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import compare_results as cr  # noqa: E402

PROTECTED = ROOT / "results" / "optimization" / "optimization_standard.json"


def test_benchmarks_only_compares_the_protected_files_and_not_the_campaign(capsys):
    assert cr.main(["HEAD", "--benchmarks-only"]) == 0
    out = capsys.readouterr().out
    assert "optimization_standard.json" in out and "campaign.json" not in out and "IDENTICAL" in out


def test_an_altered_protected_value_is_detected(tmp_path, capsys):
    backup = tmp_path / "b.json"
    shutil.copy(PROTECTED, backup)
    try:
        d = json.loads(PROTECTED.read_text())
        key = next(k for k, v in d.items() if isinstance(v, (dict, list)))
        d["__injected_change__"] = 1.0
        d[key] = {"altered": True}
        PROTECTED.write_text(json.dumps(d))
        assert cr.main(["HEAD", "--benchmarks-only"]) == 1
        assert "DIFFERENT" in capsys.readouterr().out
    finally:
        shutil.copy(backup, PROTECTED)


def test_a_missing_protected_file_fails_instead_of_being_skipped(tmp_path, capsys):
    moved = tmp_path / PROTECTED.name
    shutil.move(PROTECTED, moved)
    try:
        assert cr.main(["HEAD", "--benchmarks-only"]) == 1
        assert "MISSING" in capsys.readouterr().out
    finally:
        shutil.move(moved, PROTECTED)


def test_unknown_arguments_are_rejected():
    with pytest.raises(SystemExit) as e:
        cr.main(["HEAD", "--benchmark-only"])  # misspelt flag
    assert e.value.code == 2
