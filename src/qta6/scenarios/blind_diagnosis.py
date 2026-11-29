"""N1 Blind Diagnosis: three incidents, each with one dominant fault, diagnosed with at most two measurements.

Every number is produced by the engine: the core-circuit benchmark is an exact density-matrix fidelity of N1's own detection payload, the
readout calibration samples the assignment matrix (``qta6.mitigation.readout.calibrate``), and the memory test is a Stim + PyMatching
memory experiment (``qta6.correction.surface.run_memory``). A measurement reads *out of spec* only when its whole 95 % interval is past the
limit and *in spec* only when it is wholly inside; ``verify_case`` rejects any case where a reading is ambiguous, where not exactly one
subsystem is out of spec, or where some pair of measurements does not identify the fault.
"""

from __future__ import annotations

import itertools

import numpy as np

from ..circuits.clifford import PayloadSpec, random_clifford_payload
from ..correction.surface import run_memory
from ..detection.evaluate import evaluate_unprotected
from ..mitigation.readout import assignment_matrix, sample_counts
from ..noise.profiles import PROFILES
from ..statistics.intervals import wilson_interval

SUBSYSTEMS = ["core", "sensor", "memory"]
LIMITS = {"core": 0.85, "sensor": 0.02, "memory": 0.02}
NOMINAL = {"p2": 0.01, "ro01": 0.005, "ro10": 0.005, "p_mem": 0.003}
CASES = [
    {"id": "case1", "title": "Incident 1 - the night shift", "dominant": "core", "params": {"p2": 0.035}, "seed": 101,
     "symptoms": ["Traffic routing returned wrong answers in tonight's batch.", "Operators restarted two jobs; the failures came back."]},
    {"id": "case2", "title": "Incident 2 - the weather desk", "dominant": "sensor", "params": {"ro01": 0.06, "ro10": 0.10}, "seed": 202,
     "symptoms": ["The forecast service gives different answers to the same question.", "Nothing changed in the software since yesterday."]},
    {"id": "case3", "title": "Incident 3 - the key vault", "dominant": "memory", "params": {"p_mem": 0.01}, "seed": 303,
     "symptoms": ["Billing reports wrong totals in some runs.", "Restarting the service does not make the errors go away."]},
]
MEASUREMENTS = [
    {"id": "core_benchmark", "subsystem": "core", "title": "Core circuit benchmark",
     "what": "Runs N1's 4-qubit core circuit without protection and reports its fidelity with the ideal output (exact density matrix).",
     "spec": f"in spec: fidelity at least {LIMITS['core']}"},
    {"id": "readout_calibration", "subsystem": "sensor", "title": "Sensor readout calibration",
     "what": "Prepares |000> and |111> on the sensor lab's 3 qubits (2,000 shots each) and reports how often a bit is read wrongly.",
     "spec": f"in spec: readout error at most {100 * LIMITS['sensor']:g} %"},
    {"id": "memory_test", "subsystem": "memory", "title": "Logical memory test",
     "what": "Stores a logical qubit in the distance-3 surface code for 3 rounds (20,000 runs, Stim + PyMatching) and reports how often it is lost.",
     "spec": f"in spec: logical failure at most {100 * LIMITS['memory']:g} %"},
]
DIAGNOSES = {"core": "The core circuit is losing fidelity", "sensor": "The sensor lab misreads its qubits", "memory": "The logical memory loses its qubit"}
READOUT_SHOTS, MEMORY_SHOTS, SENSOR_QUBITS = 2000, 20000, 3


def _status(lo: float, hi: float, limit: float, higher_is_good: bool) -> str:
    good = lo >= limit if higher_is_good else hi <= limit
    bad = hi < limit if higher_is_good else lo > limit
    return "in_spec" if good else "out_of_spec" if bad else "ambiguous"


def measure_case(case: dict) -> dict[str, dict]:
    p = NOMINAL | case["params"]
    rng = np.random.default_rng(case["seed"])
    f = evaluate_unprotected(random_clifford_payload(PayloadSpec(n=4, depth=6, seed=3)), PROFILES["gate_dominated"].with_(p2=p["p2"]))
    A = assignment_matrix(SENSOR_QUBITS, p["ro01"], p["ro10"])
    bits = (np.arange(2**SENSOR_QUBITS)[:, None] >> np.arange(SENSOR_QUBITS)) & 1  # bit q of every outcome
    c0 = sample_counts(A[:, 0], READOUT_SHOTS, rng)  # prepared |000>: a 1 is an error
    c1 = sample_counts(A[:, -1], READOUT_SHOTS, rng)  # prepared |111>: a 0 is an error
    k_bits, n_bits = int((c0 @ bits).sum() + (c1 @ (1 - bits)).sum()), 2 * READOUT_SHOTS * SENSOR_QUBITS
    ro_lo, ro_hi = wilson_interval(k_bits, n_bits)
    mem = run_memory(3, 3, p["p_mem"], MEMORY_SHOTS, case["seed"])
    return {
        "core_benchmark": {"value": f, "interval": None, "status": _status(f, f, LIMITS["core"], True), "result_kind": "exact_numerical",
                           "display": f"fidelity {f:.3f} (limit {LIMITS['core']})"},
        "readout_calibration": {"value": k_bits / n_bits, "interval": [ro_lo, ro_hi], "status": _status(ro_lo, ro_hi, LIMITS["sensor"], False),
                                "counts": [k_bits, n_bits], "result_kind": "monte_carlo",
                                "display": f"{k_bits} of {n_bits} bits read wrongly: {100 * k_bits / n_bits:.2f} % (95 % CI {100 * ro_lo:.2f}-{100 * ro_hi:.2f} %)"},
        "memory_test": {"value": mem.estimate.p, "interval": list(mem.estimate.wilson), "status": _status(*mem.estimate.wilson, LIMITS["memory"], False),
                        "counts": [mem.failures, mem.trials], "result_kind": "monte_carlo",
                        "display": f"{mem.failures} of {mem.trials} runs lost the qubit: {100 * mem.estimate.p:.2f} % (95 % CI {100 * mem.estimate.wilson[0]:.2f}-{100 * mem.estimate.wilson[1]:.2f} %)"},
    }


def consistent(results: dict[str, dict], measured: list[str]) -> list[str]:
    """Faults compatible with the measured readings, under the incident model 'exactly one subsystem is out of spec'."""
    sub = {m["id"]: m["subsystem"] for m in MEASUREMENTS}
    return [h for h in SUBSYSTEMS if all((results[mid]["status"] == "out_of_spec") == (sub[mid] == h) for mid in measured)]


def verify_case(case: dict, results: dict[str, dict]) -> list[str]:
    issues = []
    if any(r["status"] == "ambiguous" for r in results.values()):
        issues.append("a reading straddles its limit")
    out = [m["subsystem"] for m in MEASUREMENTS if results[m["id"]]["status"] == "out_of_spec"]
    if out != [case["dominant"]]:
        issues.append(f"out of spec: {out}, expected only {case['dominant']}")
    for pair in itertools.combinations([m["id"] for m in MEASUREMENTS], 2):
        if consistent(results, list(pair)) != [case["dominant"]]:
            issues.append(f"measurements {pair} do not identify the fault")
    return issues


def build_blind_diagnosis() -> tuple[dict, list[dict]]:
    """(ui block, reference cases). Raises if a case is not verified: an unsolvable incident is never exported."""
    ui_cases, ref = [], []
    for case in CASES:
        res = measure_case(case)
        issues = verify_case(case, res)
        if issues:
            raise RuntimeError(f"blind diagnosis {case['id']} not verified: {issues}")
        ui_cases.append({"id": case["id"], "title": case["title"], "symptoms": case["symptoms"], "results": res})
        ref.append({"id": case["id"], "dominant": case["dominant"], "first_intervention": case["dominant"], "params": NOMINAL | case["params"]})
    ui = {"max_measurements": 2, "measurements": MEASUREMENTS, "diagnoses": DIAGNOSES, "limits": LIMITS, "cases": ui_cases,
          "model": "Incident model: exactly one subsystem is out of spec, the other two run at N1's normal noise. Every city service passes through "
                   "all three subsystems, so the symptoms alone do not say where the fault is."}
    return ui, ref
