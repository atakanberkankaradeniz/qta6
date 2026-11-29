"""Task 8 package: the session log template carries identifiers only, the protocol defines every observation, and local links resolve."""

import csv
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HEADER = ("participant_id,task_id,mission_id,status,stop_reason,total_time_s,t_first_meaningful_s,t_first_execution_s,hint_opened,"
          "sci_details_opened,facilitator_help_count,strategy_revision_score,acceptance_fidelity_score,syndrome_logical_score,stuck_reason,"
          "verbatim_response,notes").split(",")
TASKS = ["A2", "D1", "M2", "C3", "C5", "C6", "N1", "T8", "T9", "POST"]


def test_log_template_has_identifiers_only():
    path = ROOT / "docs" / "playtest_session_log_template.csv"
    with path.open(newline="", encoding="utf-8") as f:
        raw = list(csv.reader(f))
    with path.open(newline="", encoding="utf-8") as f:
        r = csv.DictReader(f)
        rows = list(r)
        assert r.fieldnames == HEADER
    assert all(len(x) == len(HEADER) for x in raw)
    assert len(rows) == 80 and len({(x["participant_id"], x["task_id"]) for x in rows}) == 80
    assert {x["participant_id"] for x in rows} == {f"P{i:02d}" for i in range(1, 9)}
    assert {x["task_id"] for x in rows} == set(TASKS)
    for x in rows:
        assert x["mission_id"] == ("" if x["task_id"] in ("T8", "T9", "POST") else x["task_id"])
        assert all(x[k] == "" for k in HEADER[3:]), f"observation cell prefilled in {x['participant_id']} {x['task_id']}"


def test_protocol_operationalizes_the_five_observations_and_forbids_fabrication():
    t = (ROOT / "docs" / "human_playtest_protocol.md").read_text(encoding="utf-8")
    for needle in ("t_first_meaningful_s", "t_first_execution_s", "strategy_revision_score", "acceptance_fidelity_score", "syndrome_logical_score",
                   "facilitator_help_count", "stop_reason = time_limit", "not_reached", "not_observed", "never** recorded as `F`",
                   "Blank means missing/not observed, never zero", "No fabricated data", "does not establish statistically reliable learning gains",
                   "27", "the linked syndrome only", "Settings → Lesson link", "?lesson=C5"):
        assert needle in t, needle
    for score in ("**0**", "**1**", "**2**"):
        assert t.count(score) >= 3
    o = (ROOT / "docs" / "playtest_prepost_study_outline.md").read_text(encoding="utf-8")
    assert "Novel transfer items" in o and "Blind scoring" in o and "not chosen here" in o


def test_relative_markdown_links_resolve(tmp_path, monkeypatch):
    sys.path.insert(0, str(ROOT / "scripts"))
    import check_md_links as c
    files = [ROOT / "README.md", *sorted((ROOT / "docs").rglob("*.md"))]
    checked, failures = c.check(files)
    assert checked > 50 and failures == []
    # the checker does catch a broken link (and ignores external URLs and code)
    bad = ROOT / "docs" / "_tmp_link_probe.md"
    bad.write_text("[ok](../README.md) [x](does/not/exist.md) [web](https://example.org) `[code](nope.md)`\n\n[ref]: missing-ref.md\n", encoding="utf-8")
    try:
        _, f2 = c.check([bad])
        assert sorted(f2) == ["docs\\_tmp_link_probe.md: does/not/exist.md", "docs\\_tmp_link_probe.md: missing-ref.md"] or \
               sorted(f2) == ["docs/_tmp_link_probe.md: does/not/exist.md", "docs/_tmp_link_probe.md: missing-ref.md"]
    finally:
        bad.unlink()
