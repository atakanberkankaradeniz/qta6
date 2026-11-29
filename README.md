# QTA6 — Quantum City

This is the public Qiskit Fall Fest 2026 submission repository. It preserves the source and commit history of the [QTA6 release](https://github.com/mnoxu/qta6/tree/a78501bea5d3389ee06e5969f0a787cea85d8e86). The live game below runs from that release's GitHub Pages deployment.

**Quantum Crisis — an interactive quantum strategy game.** You are a quantum systems engineer at the research centre that runs a fictional coastal city's experimental quantum processors, and they are failing. Choose *how* to **detect**, **mitigate** and **correct** errors under limited qubits, shots and credits. Every outcome comes from a simulation run by the project's scientific engine (Qiskit, Aer, `qiskit-paulice`, Stim, PyMatching) — including the strategies that fail.

### ▶ [Play in your browser: mnoxu.github.io/qta6](https://mnoxu.github.io/qta6/)

No install, no account, works on desktop and phone.

QuantumGrad Qiskit Fall Fest 2026 · **Beyond** track · McGill University challenge *Gamifying Quantum Error Detection, Mitigation and Correction*.

![QTA6 opening: Niels Bohr poster, with the loading indicator and the QTA6 logo in the lower corner](docs/screenshots/phase5/01_opening_1_bohr.webp)

## Play QTA6

| Way to play | Link / command | Status |
|---|---|---|
| **Live game** (GitHub Pages) | **<https://mnoxu.github.io/qta6/>** | rebuilt, tested and redeployed automatically by GitHub Actions on every push to `main` |
| **Portable release** (no install) | [`submission/release/QTA6-v1.0-static.zip`](submission/release) — unzip, then `python3 -m http.server 8080` in the folder and open <http://localhost:8080/> (Windows: `py -m http.server 8080`) | built and verified from an empty directory in Chromium, Firefox and WebKit |
| **From source** (two commands after install) | `cd frontend && npm ci && npm run build && npm run preview` → <http://127.0.0.1:4173> | verified in CI and in a clean clone |
| **Runnable notebook** (the engine, no browser) | [`notebooks/qta6_scientific_demo.ipynb`](notebooks/qta6_scientific_demo.ipynb) — executed, outputs stored | executed from start to finish in CI and in a clean clone |
| **Demo recording** (scripted, silent, captioned) | [`submission/demo/QTA6_demo.mp4`](submission/demo/QTA6_demo.mp4) — 1 min 44 s of the real game | a screen recording of the running build, not a human playthrough |

The game needs **no server and no Python**: the campaign's simulation results were precomputed by the Python engine and are replayed in the browser (the interface says so). The game opens with a short illustrated sequence about four physicists (Bohr, Feynman, Bell, Shor) — press any key or tap to skip, sound is off until you turn it on. Press **Quick Demo** on the title screen for a guided path through six missions.

## Gameplay preview

| | |
|---|---|
| ![City map with level, Quantum XP, badges and stars per mission](docs/screenshots/release1/02_city_map_progression.webp) | ![Circuit Workshop: gates dragged onto two wires prepare a Bell state; exact probabilities against the target](docs/screenshots/release1/04_circuit_workshop.webp) |
| ![Qubit Measurement Challenge: histogram, Bloch sphere with the measured component, uncertainty narrowing with shots](docs/screenshots/release1/03_measurement_bloch.webp) | ![Fault lab: one X error followed gate by gate; the sentinel that fires and why](docs/screenshots/release1/05_fault_lab.webp) |
| ![The Logical Trap: two corrections clear the same alarms; error x correction is a stabilizer for one and a logical X for the other](docs/screenshots/release1/06_logical_trap_residuals.webp) | ![PEC Budget: estimator and shot budget, mean squared error against shots](docs/screenshots/release1/07_pec_budget.webp) |
| ![Crisis mode: three districts, shared pools, drifting noise and an ageing calibration](docs/screenshots/release1/08_crisis_mode.webp) | ![Result: stars, Quantum XP, accuracy / efficiency / problem-solving summary and new badges](docs/screenshots/release1/09_result_stars_summary.webp) |
| ![Decoherence Control Room: free evolution, Hahn echo and CPMG against hold time](docs/screenshots/release1/11_decoherence_control_room.webp) | ![Quantum Meltdown: the diagnosis stage of the final mission](docs/screenshots/release1/10_quantum_meltdown_diagnosis.webp) |

Real captures of the release 1.0 production build, made by `frontend/e2e/screenshots_release1.cjs` ([all release 1.0 screenshots](docs/screenshots/release1/), earlier ones in [`docs/screenshots/phase5`](docs/screenshots/phase5)).

## What makes QTA6 different

Games exist for single pieces of the problem. QTA6 puts **detection, mitigation and correction on one shared budget** and checks each against an exact reference: the final mission (N1) restores a city network only if all three subsystems meet their own scientific target inside one shot, qubit and credit budget. The game never invents a number, keeps negative results (mitigation that is *worse* than doing nothing, checks that lower fidelity) and puts the mathematics one click behind the play. This is a statement about the sources we read ([`research/11_research_gaps.md`](research/11_research_gaps.md)), not a proof of novelty, and we do not claim that it teaches better than alternatives: that needs a study we have not run.

## Scientific approach

| Pillar | What is implemented |
|---|---|
| **Detection** | Spacetime Pauli checks via `qiskit-paulice`; exact density-matrix post-selection (post-selected fidelity, acceptance κ, overhead 1/κ, explicit κ = 0 case); four never-merged baselines; independent Pauli propagation and exact single-fault classification; Clifford versus Clifford+T (T gates placed without regard to the checks invalidate them) |
| **Mitigation** | Readout calibration and inversion (negative quasi-probabilities not clipped); global-folding zero-noise extrapolation with Richardson/linear extrapolation; uniform, Neyman and adaptive shot allocation; **fixed total shot budgets** (calibration and pilot shots are charged); bias–variance–MSE over repeated trials |
| **Correction** | Repetition code; rotated surface code d = 3, 5, 7 (Stim, circuit-level noise) decoded by PyMatching; Wilson and Clopper–Pearson intervals; qubit-round accounting; hand-decoding puzzles on code-capacity and phenomenological graphs (a cleared syndrome and a preserved logical qubit are judged separately) |
| **Optimization** | Resource ledger, exact Pareto fronts, baselines (random, greedy, exhaustive, robust), relative regret, calibration-drift robustness |

Details: [`docs/scientific_engine.md`](docs/scientific_engine.md) · [`docs/scientific_validation.md`](docs/scientific_validation.md) · every claim with its method and caveat: [`docs/scientific_claims_register.md`](docs/scientific_claims_register.md).

## Key findings (synthetic noise, committed benchmark)

* **Detection** (n = 4, depth 6, p₂ = 1 %, 4 checks, 1 % ancilla readout error, mean over 5 payload seeds — one documented configuration, not a guarantee): post-selected fidelity 0.9126 → 0.9583 while acceptance falls to 0.82. At shallow depth the checks do not help (in 9 of 215 protected runs the fidelity was not above the unprotected one). Blindly placed T gates invalidate the checks (3 checks, 8 T gates: 0.291 against 0.906 unprotected).
* **Mitigation** (fixed total shots): in **77 of 252** benchmark cells the mitigated estimate was *worse* than doing nothing. Gate-dominated, 2000 shots: unmitigated MSE 1.85 × 10⁻³, uniform 3-point Richardson 5.92 × 10⁻³, adaptive 1.22 × 10⁻². Richardson weights for scales (1,3,5) are (15/8, −5/4, 3/8): Σγ² = 167/32 ≈ 5.22 against one level with the same shots per point, and k·Σγ² = 501/32 ≈ 15.7 against spending the whole budget at the native noise level.
* **Correction** (logical failure per memory experiment, p = 0.001, rounds = d): 8.5 × 10⁻⁴ (d = 3, 51/60 000), 1.8 × 10⁻⁴ (d = 5, 11 failures), 1.7 × 10⁻⁵ (d = 7, **one** failure — not a precise suppression factor). Where distances cross over depends on the round policy: **no threshold is claimed**. With more data (`results/correction_low_p.json`: 10 independent seeds × 200 000 shots per distance) the same setting gives 7.7 × 10⁻⁴ (1 537 failures), 1.33 × 10⁻⁴ (266) and 2.0 × 10⁻⁵ (d = 7, 40 failures, Wilson 95 % [1.47, 2.72] × 10⁻⁵); the d = 5 → 7 reduction lies between 4.3 and 10.5 (conservative interval), so it is reported as an interval, not a single factor.
* **Optimization:** under calibration drift a strategy chosen on stale knowledge showed 129 % regret, a robust choice 0 %. Final mission N1: 768 executed plans, 512 feasible, 36 successful.

Tables, figures and negative results: [`docs/benchmark_results.md`](docs/benchmark_results.md), [`results/`](results).

## How to play

Press **Quick Demo** for six guided missions, or **Play** for the **37-mission campaign** (6 districts) that ends with the final operation, **Quantum Meltdown**. Each mission states its operation and goal, your resources and the controls; the result appears at once with a short explanation. The default view stays simple; *Scientific details* (baselines, estimator statistics, mathematics) and the *Quantum Codex* hold the advanced material.

| mechanic | missions | what you do |
|---|---|---|
| Qubit Measurement Challenge | A1–A3 | spend shots, watch the histogram fill, see the measured Bloch-vector component and its uncertainty narrow |
| Circuit Workshop | A5 | drag H, X, Z, S and CNOT onto two wires to prepare all four Bell states; read the result in the ZZ or XX basis (exact statevector, checked against Qiskit) |
| Decoherence Control Room | A6 | hold a qubit against T1/T2 and a slow frequency offset with free evolution, a Hahn echo or CPMG |
| Error Hunter | A4, C1 | read the parity lamps and flip the faulty qubit |
| Detection + fault lab | D1–D6, O1, O3 | place sentinels; trace one X/Y/Z error gate by gate and see which sentinel fires and why |
| Error Mitigation | M1–M8 | split a fixed shot budget between calibration, extrapolation and PEC |
| Surface Code Defense | C2–C12 | connect defects on the lattice; see the operator your correction leaves behind; compare decoders; find the chip whose neighbouring qubits fail together (C12) |
| Crisis mode | city map | keep three districts running for four rounds on shared, drifting resources |
| Blind Diagnosis | N1 | optional start of Quantum Meltdown: find the failing subsystem with at most two measurements |
| Lesson links | Settings | teachers and playtest facilitators copy a link to one mission, verified variant and starting sample; it opens in a temporary session |

**Progression:** 1–3 stars per mission (goal met · efficiency ≥ 80 % of the best passing plan · the best passing plan), Quantum XP and levels, 14 badges, and an end-of-mission summary of scientific accuracy, resource efficiency and problem solving. A plan that misses a goal scores 0 however cheap it was. Restarting a mission deals one of its **verified variants**, so a memorised answer does not carry over. An optional **challenge mode** (Settings) adds a timer and a par time; it never changes a result. Sound is off until you turn it on; any key or tap skips the opening; keyboard, touch and enlarged-text modes are supported.

What changed in this release, item by item, with its tests: [`docs/release_1_0_changes.md`](docs/release_1_0_changes.md).

## How to reproduce

Requires Python 3.12 and Node.js ≥ 20 (no GPU). Playwright browsers are only needed for the end-to-end tests.

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-lock.txt && pip install -e . --no-deps
python -m qta6.cli doctor                               # environment diagnostics and a smoke test
pip install -e ".[dev,notebook]" && pytest              # Python tests
python scripts/make_notebook.py --execute               # re-run the notebook end to end
python -m qta6.cli benchmark --profile standard         # about 60 s on 4 cores; regenerates results/
python scripts/compare_results.py HEAD                  # scientific regression against the committed results
```

```bash
cd frontend && npm ci && npm run typecheck && npm test  # frontend tests
npm run build && npm run preview                        # the game at http://127.0.0.1:4173
npx playwright install chromium firefox webkit && npm run e2e   # real-browser audits (QTA6_BROWSER=firefox|webkit for the others)
cd .. && python scripts/make_release.py                 # portable static archive in release/
```

The **live Sandbox** (optional): `uvicorn qta6.api.app:app --port 8000`. A full clean-room check (fresh clone, fresh environment, every gate) is `scripts/clean_room_check.sh`; its latest result is in [`docs/phase5_release_validation.md`](docs/phase5_release_validation.md).

## Limitations

Synthetic noise models only (not IQM or IBM calibration data); **no quantum-hardware execution**; campaign outcomes are precomputed by the engine and replayed (the Circuit Workshop computes an exact two-qubit statevector in the browser, checked against Qiskit); the manual decoder uses simplified models (named in the game); the extension missions (twirling, PEC, decoder comparison, ambiguous syndrome) use small models whose limits are stated on screen, and the decoder operation counts are a model, not a latency measurement; the crisis mode's prices are game rules; **no human playtest has been run** (the protocol, log template and a learning-study outline are ready: [`docs/human_playtest_protocol.md`](docs/human_playtest_protocol.md)); no human listening review of the (algorithmic) soundtrack, no screen-reader or physical-device test; no project licence has been chosen. Tensor-network decoding, PNA/SLC and correlated noise models beyond the depolarizing decomposition are deferred. See [`docs/known_limitations.md`](docs/known_limitations.md) and [`docs/phase5_outstanding_work.md`](docs/phase5_outstanding_work.md). **What we would do next:** a human playtest and listening review, a hardware adapter (an isolated IQM environment and a fake-backend run exist), more mitigation and decoding methods, correlated noise.

## Team and AI assistance

**Team members** · [@emreq3](https://github.com/emreq3) · [@kazmamuk](https://github.com/kazmamuk)

For submission, Codex also compared the two candidate builds, checked the live demo, and prepared the public repository and its submission links.

**AI assistance (disclosed as the competition requires).** An AI coding assistant (a large language model used through an agentic coding tool in a cloud environment) **wrote the code, tests, benchmark and figure scripts, frontend, CI configuration, schemas, documentation, procedural artwork (SVG generated by code) and audio (Web Audio synthesis) in this repository**, ran the tests, benchmarks and headless-browser audits, and produced the screenshots, notebook, write-up, presentation and demo recording from the running code. No image- or audio-generation model was used, and no result was typed in by hand: all numbers come from running the engine. Commits carry the project owner's Git identity, but **the work in them is AI-generated and must not be read as independently written by the team**; the team must review, understand and verify it before presenting it as its own. Phase-by-phase account: [`docs/ai_assistance.md`](docs/ai_assistance.md).

**Opening sequence.** The four physicist portraits and their backdrops are original vector illustrations drawn by the assistant while looking at public-domain and Creative-Commons reference photographs for likeness (provenance: [`docs/portrait_provenance.md`](docs/portrait_provenance.md)); no photograph is embedded; the portraits are stylized interpretations, not endorsed by the scientists. The 90 BPM opening music is an original composition written as code and shares nothing with any commercial game.

**Team contributions.** The project owner chose the challenge and the track, wrote the specification of every development phase (scope, constraints, quality bar, what must not be claimed), and decides what is submitted. *The team must add here, before submitting, what each member actually did — reading, testing, decisions, changes — and nothing else is claimed on their behalf.* The competition rewards work that is substantially the team's own.

## Documentation

[`docs/release_1_0_changes.md`](docs/release_1_0_changes.md) (this release) · [`docs/phase5_summary.md`](docs/phase5_summary.md) · [write-up (PDF)](submission/project_writeup.pdf) · [presentation](submission/presentation) · [submission instructions](submission/SUBMIT_THIS.md) · [architecture](docs/architecture.md) · [scientific engine](docs/scientific_engine.md) · [game design](docs/game_design.md) · [benchmark results](docs/benchmark_results.md) · [claims register](docs/scientific_claims_register.md) · [math rendering audit](docs/phase5_math_rendering_audit.md) · [audio audit](docs/phase5_audio_audit.md) · [browser validation](docs/phase5_browser_validation.md) · [accessibility](docs/phase5_accessibility.md) · [performance](docs/phase5_performance.md) · [release validation](docs/phase5_release_validation.md) · [deployment](docs/deployment.md) · [human playtest protocol](docs/human_playtest_protocol.md) with its [log template](docs/playtest_session_log_template.csv) and [learning-study outline](docs/playtest_prepost_study_outline.md) · [audio listening checklist](docs/audio_listening_checklist.md) · research: [`research/`](research/README.md).

## Credits and attribution

Built for QuantumGrad Qiskit Fall Fest 2026. All artwork is original procedural SVG and all sound is synthesised in the browser; bundled third-party components are KaTeX (MIT), React (MIT) and the Orbitron, Rajdhani, Inter and JetBrains Mono fonts (SIL OFL 1.1) — inventory in [`docs/asset_manifest.md`](docs/asset_manifest.md). QTA6 is an independent project: it is **not affiliated with, endorsed by or derived from Rockstar Games, Take-Two Interactive or any Grand Theft Auto title**, and uses none of their assets, names, logos, maps, characters or music. No project licence has been chosen yet; all rights are reserved by the project owner until one is added.
