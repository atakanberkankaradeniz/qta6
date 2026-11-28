# Release 1.0 — what changed in the final development round

Every change keeps the rule of the project: the browser shows results produced by the scientific engine (or, for the circuit puzzle, an exact simulation checked against Qiskit) and never invents a number. Each item names its tests.

## 1. Mission success and efficiency are separate (grading)
* `qta6.game.grading`: a plan that misses any goal or budget condition scores **0**; a passing plan scores **60 + 40 × efficiency**, efficiency = its weighted quality ÷ the best passing plan's quality. Before, C6 gave the failing distance 3 (fewer qubits) 86.2 and the only passing distance 5 79.9; now 0 and 100.
* Every condition carries the measured value ("yours: p_L = 0.650 %, 95 % upper bound 0.734 %"); a failed attempt gets a verdict naming the missed goal and the resources used against the budget (with a sentence when the cheaper plan saved resources but missed the target). Live missions (decoding, diagnosis, circuit puzzle) use the same gate. The result screens show mission result, goals met, efficiency and score as separate indicators.
* Tests: `tests/gameplay/test_grading.py`; browser conformance in `frontend/tests/engine.test.ts`.

## 2. Physical consequences, step by step
* **Fault lab** (detection missions): place an X, Y or Z error anywhere in the protected circuit and step through its propagation (H swaps X and Z, S and √X make Y, CZ spreads it). Each sentinel's Z readout is propagated back to the error to show *what it watches there* and why it fires (anticommutation). The verdict says whether the shot is discarded, kept and harmless (acts like a stabilizer), or kept and damaged. T gates stop Clifford tracking explicitly (D4's lesson). Conformance: 220 Python single-fault vectors (`fault_vectors`) in `frontend/tests/faultLab.test.ts`.
* **Residual operators** (code-capacity decoding, open by default in C5): after a submission the injected error is revealed and, for two syndrome-clearing corrections of opposite logical class and for the player's own, the operator *error × correction* is drawn: a product of highlighted X checks (harmless) or a logical X. Exact GF(2) decomposition, mirrored in TypeScript. Tests: `tests/physics/test_residual.py`, `frontend/tests/engine.test.ts`.

## 3. Verified mission variants
* 15 missions (D1, D2, D3, D5, M1, M2, M3, C2–C6, C8, O2) have five extra variants each (70 in total): other circuits and fault locations, noise, budgets, syndrome patterns and edge weights, calibration age. A candidate ships only if it is solvable, a winning plan fits the budget and a mission-specific lesson check passes (e.g. D5: the most protected plan really is worse than no protection). Rejected candidates are listed in `generator.variants`.
* Variant payloads are stored per district (`data/variants/<district>.json`) and fetched when a mission of that district opens. The first attempt plays the original scenario (the Quick Demo always does); each finished attempt or restart deals the next variant. Tests: `tests/gameplay/test_variants.py` (every variant won through the state machine).

## 4. Crisis mode
* A separate mode (city map and main menu): keep Neon Labs (sentinels), Sunset Bay (mitigation shots) and Quantum Core (memory distance) running for four rounds on one pool of qubits and shots per round and credits that carry over. The device drifts every round; plans use the estimates of the **last calibration**, outcomes are the engine's results under the true noise. A calibration refresh costs shots and credits now; skipping it means planning on old numbers and correcting readout with an old confusion matrix later (`evaluate_strategy(..., A_fixed=...)`).
* An exact dynamic-programming solver proves the scenario can be won (12 of 12 district-rounds at best; the win threshold is 10) and that the all-maximum plan does not fit the pools. Rules are mirrored in the browser and conformance-tested. Tests: `tests/gameplay/test_crisis.py`, `frontend/tests/crisis.test.ts`.
* N1 now states what it is: three separate tasks judged on one budget, **not** one circuit protected by detection, mitigation and correction in sequence (a research extension that has not been designed or validated).

## 5. The scientific extensions as missions
| mission | mechanic | model and limits (stated in the game) |
|---|---|---|
| M7 Coherent Build-up | twirling on/off × depth | one qubit, exact density matrices; coherent error grows like (Lθ/2)², twirled like Lθ²/4 |
| M8 PEC Budget | estimator × shot budget | toy single-qubit depolarizing model; PEC unbiased with the right model, variance × γ^{2L}; a stale model stays biased |
| C9 Decoder Duel | MWPM or union-find × distance | exact code-capacity enumeration; operation counts are a model of textbook implementations, not a latency measurement |
| C10 Ambiguous Syndrome | lightest error or most likely class | exact enumeration of every consistent error; such syndromes are rare |
| C11 Correlations Matter | standard or correlated matching × distance | Stim circuit-level memory, PyMatching 2.4 `enable_correlations=True` on the same samples; needs Stim's decomposition into graphlike parts |
Tests: `tests/physics/test_extension_missions.py`.

## 6. Sandbox
Live experiments (optional local API) are shown as tables and charts: a logical-failure sweep over p for d = 3, 5, 7 with an explicit round policy, independent seeds and Wilson bands; two mitigation methods compared on the same task, budget and random streams; two sentinel placements side by side; a saved comparison list; CSV, JSON and SVG export. More low-p data: `scripts/low_p_correction.py` → `results/correction_low_p.json` (p = 0.001, 10 seeds × 200 000 shots per distance): d = 3: 1 537 failures, d = 5: 266, d = 7: **40** (p_L = 2.0 × 10⁻⁵, Wilson 95 % [1.47, 2.72] × 10⁻⁵); the d = 5 → 7 ratio is only reported as a conservative interval, 4.3 to 10.5. The committed 60 000-shot benchmark (one failure at d = 7) is unchanged. These samples were drawn on the development machine; Stim gives different but statistically equivalent samples on other machines.

## 7. Data contract
`qta6.export.models` (pydantic) types the campaign per mission kind; `scripts/generate_ts_types.py` writes the JSON Schema and `frontend/src/generated/campaign.ts` (`--check` in CI and tests). The export validates the campaign and every variant; the browser validates each mission when it loads and withholds an invalid mission (and its dependants) with a readable reason. Responsibilities and "how to add a mission": [`architecture.md`](architecture.md). Version 1.0.0 everywhere; the Apache-2.0 field was removed because no licence has been chosen. The per-kind presentation data inside the mission workspaces are still accessed loosely typed (after validation). Tests: `tests/unit/test_data_contract.py`, `frontend/tests/validate.test.ts`.

## 8. Real-player observation package
[`human_playtest_protocol.md`](human_playtest_protocol.md) (27-minute plan, the C5 probe, time-limit rules, the five observations with scoring rubrics, the help rule), [`playtest_session_log_template.csv`](playtest_session_log_template.csv) (identifiers only), [`playtest_prepost_study_outline.md`](playtest_prepost_study_outline.md). **No session has been run.** Tests: `tests/unit/test_playtest_package.py`.

## Gameplay redesign ("Quantum Crisis")
* **Story:** you are a quantum systems engineer at the research centre that runs Quantum City's processors; every mission has an operational goal; the final mission is **Quantum Meltdown** (diagnose → detect → mitigate → correct → review → execute and verify), with a diagnosis stage built from the engine's numbers for the unprotected systems.
* **Mechanics per mission type:** Qubit Measurement Challenge (A1–A3: histogram, Bloch sphere with only the measured component and its 2σ bar, the uncertainty narrowing with shots); Error Hunter (A4, C1: click the qubit to flip); **Circuit Workshop** (A5, new: drag-and-drop gates, exact two-qubit statevector checked against Qiskit); **Decoherence Control Room** (A6, new: T1/T2 and a slow frequency offset, free evolution vs Hahn echo vs CPMG, Qiskit Aer density matrices checked against the closed form); Error Mitigation challenges (M1–M8); Surface Code Defense (C2–C11 with the residual view); crisis mode; Quantum Meltdown.
* **Progression:** 1–3 stars (pass, efficiency ≥ 80 %, best passing plan), Quantum XP and levels, 14 badges, an end-of-mission summary of scientific accuracy, resource efficiency and problem solving, a processor-health gauge, success/failure animations (reduced-motion respected) and an **optional** challenge timer (never part of success).
* Tests: `frontend/tests/progression.test.ts`, `frontend/tests/circuit.test.ts`, `tests/physics/test_academy_new.py`; every mission is played in real browsers by `frontend/e2e/campaign.cjs`.

## Data provenance of this release
The committed campaign, variant and crisis data were rebuilt on `ubuntu-latest` by `.github/workflows/regenerate-data.yml`, the platform of the original data. On the 29 original missions the rebuilt scientific values are identical to the original release (the only difference is a wall-clock decode time); `scripts/compare_results.py <baseline> --benchmarks-only` shows the protected benchmark files unchanged.
