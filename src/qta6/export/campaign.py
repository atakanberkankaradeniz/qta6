"""Export and validate the campaign data consumed by the frontend and the API."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema

from ..scenarios.build import build_campaign

ROOT = Path(__file__).resolve().parents[3]
SCHEMA_PATH = ROOT / "schemas" / "campaign.schema.json"
DEFAULT_OUT = ROOT / "frontend" / "public" / "data" / "campaign.json"


def validate(data: dict, variants: dict | None = None) -> None:
    """Hand-written schema, then the typed contract (qta6.export.models; the browser checks the same generated schema), then cross-references.
    Every variant is validated as the mission it produces."""
    from .models import validate_campaign
    schema = json.loads(SCHEMA_PATH.read_text())
    jsonschema.validate(data, schema)
    validate_campaign(data)
    by_id = {m["id"]: m for m in data["missions"]}
    for payload in (variants or {}).values():
        for mid, vs in payload.items():
            for v in vs:
                validate_campaign(dict(data, missions=[apply_variant(by_id[mid], v)]))
    ids = [m["id"] for m in data["missions"]]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate mission ids")
    for m in data["missions"]:
        for r in m["unlock_requires"]:
            if r not in ids:
                raise ValueError(f"mission {m['id']} requires unknown mission {r}")


def export_campaign(profile: str, out: Path | None = None, only: list[str] | None = None, progress=None) -> Path:
    data = build_campaign(profile, only=only, progress=progress)
    variants = data.pop("_variants", {})
    if not only:
        validate(data, variants)
    path = out or DEFAULT_OUT
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, separators=(",", ":"), default=float))
    vdir = path.parent / "variants"  # one file per district, fetched by the browser only when a mission of that district is opened
    vdir.mkdir(exist_ok=True)
    for old in vdir.glob("*.json"):
        old.unlink()
    from ..scenarios.build import PROFILE_SIZES
    from ..scenarios.crisis import build_crisis
    if not only:  # the crisis mode's engine results, fetched only when the mode is opened
        (path.parent / "crisis.json").write_text(json.dumps({"schema": data["schema"]} | build_crisis(PROFILE_SIZES[profile]),
                                                            separators=(",", ":"), default=float))
    for district, payload in variants.items():
        (vdir / f"{district}.json").write_text(json.dumps({"schema": data["schema"], "district": district, "missions": payload},
                                                          separators=(",", ":"), default=float))
    return path


def load_campaign(path: Path | None = None, with_variants: bool = False) -> dict:
    """The exported campaign; with ``with_variants`` every mission that has variants gets them under ``variants`` (from the district files)."""
    p = path or DEFAULT_OUT
    data = json.loads(p.read_text())
    if with_variants:
        for m in data["missions"]:
            if "variants_file" in m:
                vf = p.parent / "variants" / Path(m["variants_file"]).name
                m["variants"] = json.loads(vf.read_text())["missions"][m["id"]]
    return data


def apply_variant(mission: dict, variant: dict) -> dict:
    """The mission as played with ``variant``: the variant replaces the scientific payload and any text it overrides."""
    keep = {k: v for k, v in mission.items() if k not in ("variants",)}
    return keep | {k: v for k, v in variant.items() if k not in ("id", "label", "params", "lesson")} | {"variant": {"id": variant["id"], "label": variant["label"]}}
