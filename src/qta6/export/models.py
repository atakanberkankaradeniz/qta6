"""Typed data contract of the exported campaign (pydantic). Single source for the JSON Schema and the generated TypeScript types.

* ``ui`` models forbid unknown keys: a misspelt presentation field fails the export instead of silently breaking a screen;
* outcome models require every field the browser reads for that mission kind and allow the extra scientific fields;
* a mission is a union discriminated by ``kind``; decoding and diagnosis have no precomputed outcomes (they are evaluated live).

``scripts/generate_ts_types.py`` writes ``schemas/campaign.models.schema.json`` and ``frontend/src/generated/campaign.ts`` from these models;
the browser validates every mission against the same schema when the campaign loads (``frontend/src/validate.ts``).
"""

from __future__ import annotations

from typing import Annotated, Any, Literal, Union

from pydantic import BaseModel, ConfigDict, Discriminator, Field, StrictBool, Tag


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Open(BaseModel):
    model_config = ConfigDict(extra="allow")


# ------------------------------------------------------------------------------------------------ shared pieces
class Condition(Strict):
    id: str
    text: str
    met: StrictBool
    value: str | None = None


class Explanation(Strict):
    plain: str = ""
    scientific: str = ""
    math: str = ""
    refs: list[str] = []
    verdict: str | None = None


class ResourceUse(Strict):
    resource: str
    label: str
    used: float
    cap: float | None = None


class Goals(Strict):
    met: int
    total: int


class Graded(Open):
    """Fields every graded (precomputed) action carries: mission result and efficiency are separate indicators."""
    success: StrictBool
    score: float | None
    conditions: list[Condition]
    explanation: Explanation
    result_kind: str | None = None
    units: dict[str, float] = {}
    goals: Goals | None = None
    efficiency: float | None = None
    quality: float | None = None
    resource_use: list[ResourceUse] = []
    score_breakdown: dict[str, Any] | None = None


class Infeasible(Strict):
    """An action that cannot be built (e.g. more checks than the circuit allows)."""
    key: str
    feasible: Literal[False]
    reason: str = ""
    mask: int | None = None
    mode: str | None = None
    targets: list[int] | None = None
    choice: dict[str, str] | None = None
    result_kind: str | None = None
    success: Literal[False] | None = None
    conditions: list[Condition] | None = None
    score: None = None


# ------------------------------------------------------------------------------------------------ outcomes per kind
class ExperimentOutcome(Graded):
    basis: str
    shots: int
    counts: dict[str, int]
    estimate: dict[str, Any]
    summary: str


class RepetitionOutcome(Graded):
    instance: str
    recovery: int | None
    injected_error: str
    fidelity: float
    corrected: StrictBool
    syndrome: list[int]


class DetectionOutcome(Graded):
    key: str
    feasible: Literal[True]
    mask: int
    mode: str
    targets: list[int]
    gates: list[list[str | int]]
    n_data: int
    ancillas: list[int]
    stabilizers: list[str] | None
    ancilla_qubits: int
    extra_two_qubit_gates: int
    postselected_fidelity: float | None
    acceptance: float
    unprotected_fidelity: float
    baseline_fidelity: float
    validity: dict[str, Any]
    on_pareto_front: StrictBool
    dominated_by: list[str]


class OptimizationOutcome(DetectionOutcome):
    regret: float


class MitigationOutcome(Graded):
    key: str
    feasible: Literal[True]
    choice: dict[str, str]
    summary: dict[str, float]
    resources: dict[str, float]
    mse_ratio: float
    scales: list[int]


class DistanceOutcome(Graded):
    d: int
    p: float
    p_logical: float
    wilson95: list[float]
    trials: int
    failures: int
    physical_qubits: int
    qubit_rounds: int


class DriftOutcome(Graded):
    key: str
    bought_calibration: StrictBool
    regret_ratio: float
    true_summary: dict[str, float]
    estimated_summary: dict[str, float]


class PlanOutcome(Graded):
    feasible: StrictBool
    detection_key: str
    mitigation: str
    mitigation_total: int
    distance: int | None
    detection: dict[str, Any]
    mitigation_metrics: dict[str, Any]
    correction: dict[str, Any] | None
    totals: dict[str, float]


class Metric(Strict):
    label: str
    value: float | int | list[float] | None
    fmt: str | None = None


class ChoiceOutcome(Graded):
    key: str
    choice: dict[str, str]
    metrics: list[Metric]


# ------------------------------------------------------------------------------------------------ ui per kind
class ExperimentUi(Strict):
    bases: list[str]
    shots: list[int]
    runs: int
    mode: str
    shot_cap: int


class RepetitionUi(Strict):
    instances: list[dict[str, Any]]
    recovery_options: list[str]


class DetectionUi(Strict):
    n: int
    payload_gates: list[list[str | int]]
    modes: list[str]
    budget: dict[str, int]
    t_count: int
    min_acceptance: float
    profile: str


class OptimizationUi(DetectionUi):
    objectives: list[dict[str, str]]


class DiagnosisUi(Strict):
    circuit_gates: list[list[str | int]]
    n_data: int
    ancillas: list[int]
    observed_syndrome: list[int]
    candidates: list[dict[str, Any]]


class MitigationUi(Strict):
    dims: dict[str, list[str]]
    total_shots: int
    dim_labels: dict[str, str]
    ideal: float
    curve: dict[str, dict[str, float]]
    unmitigated: dict[str, float]
    profile: str
    readout_profile: dict[str, Any]
    task: dict[str, int]


class XCheck(Strict):
    index: int
    support: list[int]


class DecodingUi(Strict):
    instances: list[dict[str, Any]]
    graph: str
    mode: Literal["reproduce", "decode"]
    d: int
    p: float
    rounds: int
    model: dict[str, str]
    geometry: dict[str, Any] | None = None
    x_checks: list[XCheck] | None = None


class DistanceUi(Strict):
    distances: list[int]
    p: float
    qubit_budget: int
    target_pl: float
    shots: int
    model: dict[str, str]
    rounds_rule: str


class DriftUi(Strict):
    strategies: list[dict[str, Any]]
    calibration_cost_shots: int
    total_shots: int
    drift_factor: float
    estimated_best: str


class PlanUi(Strict):
    detection_options: dict[str, dict[str, Any]]
    mitigation_options: list[str]
    mitigation_totals: list[int]
    distances: list[int]
    caps: dict[str, float | None]
    payload_gates: list[list[str | int]]
    n: int
    correction_rows: dict[str, dict[str, Any]]
    blind: dict[str, Any] | None = None


class CircuitInstance(Strict):
    id: str
    target_name: str
    label: str
    target: list[list[float]]
    required: StrictBool = True
    max_gates: int | None = None


class CircuitUi(Strict):
    qubits: int
    slots: int
    max_gates: int
    palette: list[str]
    instances: list[CircuitInstance]
    fidelity_goal: float
    model: str
    bases: list[str] | None = None


class ChoiceOption(Strict):
    value: str
    label: str


class ChoiceUi(Strict):
    question: str
    dims: dict[str, list[ChoiceOption]]
    dim_labels: dict[str, str]
    model_limits: str
    chart: dict[str, Any] | None = None
    table: dict[str, Any] | None = None
    lattice: dict[str, Any] | None = None
    ambiguity: dict[str, Any] | None = None
    evidence: dict[str, Any] | None = None


# ------------------------------------------------------------------------------------------------ missions
class Resources(Strict):
    credits: float
    caps: dict[str, float]


class VariantRef(Strict):
    id: str
    label: str
    params: dict[str, Any]
    lesson: str


class MissionBase(Open):
    id: str = Field(pattern=r"^[A-Z][0-9]{1,2}$")
    district: str
    order: int
    title: str
    difficulty: Literal["beginner", "intermediate", "advanced"]
    pillar: str
    story: str
    learning_objective: str
    noise_profile: str
    resources: Resources
    allowed_actions: list[str]
    constraints: list[str]
    success_conditions: list[str]
    unlock_requires: list[str]
    reference: dict[str, Any]
    noise: dict[str, str]
    provenance: dict[str, Any]
    config_public: dict[str, Any]
    variants_index: list[VariantRef] | None = None
    variants_file: str | None = None


def _feasibility(v: Any) -> str:
    f = v.get("feasible") if isinstance(v, dict) else getattr(v, "feasible", None)
    return "infeasible" if f is False else "action"


def _m(kind: str, ui: type, out: type | None, can_be_unbuildable: bool = True):
    # an action that could not be built carries feasible=False and is checked against Infeasible; every other action against the kind's model
    outs = (dict[str, Annotated[Union[Annotated[out, Tag("action")], Annotated[Infeasible, Tag("infeasible")]], Discriminator(_feasibility)]]
            if out is not None and can_be_unbuildable else dict[str, out] if out is not None else dict[str, Any])
    return type(f"{kind.capitalize()}Mission", (MissionBase,), {"__annotations__": {"kind": Literal[kind], "ui": ui, "outcomes": outs}})


ExperimentMission = _m("experiment", ExperimentUi, ExperimentOutcome)
RepetitionMission = _m("repetition", RepetitionUi, RepetitionOutcome)
DetectionMission = _m("detection", DetectionUi, DetectionOutcome)
OptimizationMission = _m("optimization", OptimizationUi, OptimizationOutcome)
DiagnosisMission = _m("diagnosis", DiagnosisUi, None)
MitigationMission = _m("mitigation", MitigationUi, MitigationOutcome)
DecodingMission = _m("decoding", DecodingUi, None)
DistanceMission = _m("distance", DistanceUi, DistanceOutcome)
DriftMission = _m("drift", DriftUi, DriftOutcome)
# in the plan missions feasible=False means "over the shared budget": the plan was still simulated in full
JointMission = _m("joint", PlanUi, PlanOutcome, can_be_unbuildable=False)
IntegratedMission = _m("integrated", PlanUi, PlanOutcome, can_be_unbuildable=False)
ChoiceMission = _m("choice", ChoiceUi, ChoiceOutcome)
CircuitMission = _m("circuit", CircuitUi, None)

Mission = Annotated[Union[ExperimentMission, RepetitionMission, DetectionMission, OptimizationMission, DiagnosisMission, MitigationMission,  # type: ignore[valid-type]
                          DecodingMission, DistanceMission, DriftMission, JointMission, IntegratedMission, ChoiceMission, CircuitMission], Field(discriminator="kind")]


class District(Strict):
    id: str
    name: str
    order: int
    pillar: str
    blurb: str


class GlossaryEntry(Open):
    term: str
    pillar: str
    level: str
    def_: str = Field(alias="def")
    tex: str | None = None


class Campaign(Open):
    schema_: str = Field(alias="schema")
    generator: dict[str, Any]
    notice: str
    districts: list[District]
    missions: list[Mission]
    glossary: list[GlossaryEntry]
    test_vectors: list[dict[str, Any]]
    fault_vectors: list[dict[str, Any]]
    circuit_vectors: list[dict[str, Any]] = []
    state_machine: dict[str, list[str]]
    credit_prices: dict[str, float]


def validate_campaign(data: dict) -> Campaign:
    return Campaign.model_validate(data)
