# Human playtest protocol (materials only — no playtest has been run)

**Status: pending team action.** Nothing in the repository reports results from human participants. The campaign has only been completed by automated drivers (engine and real browsers), which is not a user study.

**No fabricated data.** Never enter simulated, invented, inferred or placeholder measurements, scores or participant quotes — not in the log, not in a summary, not "for illustration". A cell is filled only from an actual session with a consenting participant. A blank cell means *missing or not observed*; it is never read as zero.

**What this study can and cannot show.** With 5–8 participants this exercise identifies usability problems and exploratory comprehension issues. It does not establish statistically reliable learning gains, and no claim about educational effectiveness may be drawn from it. A learning-effect study is a separate design: [`playtest_prepost_study_outline.md`](playtest_prepost_study_outline.md).

Recording sheet: [`playtest_session_log_template.csv`](playtest_session_log_template.csv) (one row per participant × task).

## Goals
1. Can a newcomer start the game and understand what to do without help?
2. Can they finish the **Quick Demo** and explain the idea of each pillar afterwards?
3. Are the simplified default views enough, and do people find "Scientific details" when they want them?
4. Do players understand acceptance versus conditional fidelity, and a clean syndrome versus logical success?

## Participants
5–8 people if possible: at least two with no quantum background, two with a physics or computing background, one using a keyboard only, one on a phone. Record only a pseudonym (P01–P08), an age band, relevant background and the device. No names, e-mail addresses or recordings of faces in this repository. Obtain consent before the session.

## Before the session
* Use a fresh private/incognito window per participant (so no earlier progress or settings are present), the live game URL or `npm run preview`.
* Facilitator script: "We are testing the game, not you. Please think aloud. I will mostly stay quiet; if I say something, I will note it."
* Do not explain the interface. Ask the participant to choose whether sound is on; note the choice in `notes` of the A2 row.

## Session plan (planned budget: 27 minutes)

The minutes below are **scheduling targets, not observed results**. They do not appear in the log.

| order | task_id | what the participant does | planned minutes |
|---|---|---|---|
| — | — | introduction, consent, setup | 2 |
| 1 | A2 | Quick Demo step 1: *The Invisible Phase* | 2 |
| 2 | D1 | Quick Demo step 2: *Sentinel Deployment* (then the acceptance probe, C) | 3 |
| 3 | M2 | Quick Demo step 3: *Shot Budget* | 2 |
| 4 | C3 | Quick Demo step 4: *Connect the Defects* (then the syndrome probe, D) | 3 |
| 5 | C5 | single-instance probe of *The Logical Trap* (see below) | 2 |
| 6 | C6 | Quick Demo step 5: *Distance Decision* | 2 |
| 7 | N1 | Quick Demo step 6: *Quantum Meltdown* (final mission) | 5 |
| 8 | T8 | open "Scientific details" on any result and the Quantum Codex | 1 |
| 9 | T9 | open Settings and set Text size to Large | 1 |
| 10 | POST | post-session comprehension probes and questionnaire | 4 |
| | | **total** | **27** |

### When a time budget expires
* Say neutrally: "Let's move on to the next part." Stop the task and record `stop_reason = time_limit`, the elapsed time, and **leave `status` blank** (no task outcome was observed). A time-limited task is **never** recorded as `F`.
* If the session ends before a task is started, record `stop_reason = not_reached` for that row and leave every other field blank.
* If something could not be observed (camera angle, a crash, the facilitator missed it), record `stop_reason = not_observed` and explain in `notes`.
* Planned minutes may be redistributed within the 27-minute budget if a participant is fast; never extend a task to obtain a "success".

### The single-instance C5 probe
C5 is **not** part of the six-mission Quick Demo; it is an additional probe. It is opened with a **lesson link**, so no console and no seeded save are needed:
1. **Before the session** (once): on the game page open **Settings → Lesson link**, choose **C5 · The Logical Trap**, scenario **original scenario** (or a verified variant, if the study uses one) and **Start on: syndrome 1**, then **Copy link**. The link looks like `…/?lesson=C5` (a variant or a second syndrome adds `&variant=N` / `&sample=2`). Every participant gets the same link, so everyone starts on the same syndrome.
2. Right after the Quick Demo task C3 (order 5 in the plan), open the link **in a new tab** of the participant's browser. It goes straight to the C5 briefing (no opening sequence, no campaign needed; C5 is open even if the campaign was never started) → **Begin mission**. The participant plays **the linked syndrome only**: one correction, one submission. The probe ends after the first submission and its feedback (or when the 2-minute budget expires). Two participants may try different corrections on the same syndrome.
3. Close the lesson tab and go back to the Quick Demo tab: step 5 (C6). The Quick Demo remembers its own progress.
4. Nothing to reset: lesson progress lives only in that tab (sessionStorage) and the campaign save and Quick Demo progress are not changed. Closing the tab or the private window discards it.

If the facilitator has to run the probe at another point (for example after N1), record the actual order in the C5 row's `notes`.

## What counts as facilitator help
* **Help** is any facilitator utterance or action that gives task-relevant information: where to click, what a control or term means, which option to choose, or confirming/denying that something is right. Every instance increments `facilitator_help_count` on that task's row and is described in `notes`.
* **Neutral prompts** are not help and are not counted: think-aloud reminders ("please keep talking"), "take your time", "what are you looking for?", "what would you try next?", and the standard probe questions below. Note them in `notes` if they changed what happened.
* **One rule for every session:** after **60 seconds without progress**, give one neutral prompt; after another **60 seconds**, give the smallest help that unblocks (pointing to the area of the screen, not the answer) and count it. Never assist silently (no pointing at the screen without recording it).
* Interventions are recorded instead of hidden: if the facilitator helped, the task is `H`, not `S`.

## Status codes
| code | meaning |
|---|---|
| `S` | completed independently (no help as defined above) |
| `H` | completed with help (`facilitator_help_count` ≥ 1) |
| `F` | an unsuccessful attempt under the task's own criteria (for missions: the game reported the goal as not met and the participant ended the attempt), observed in full |
| `Drop` | the participant voluntarily abandons the task or the session |
| *(blank)* | no task outcome was observed: see `stop_reason` (`time_limit`, `not_reached`, `not_observed`) |

## The five observations

### A. Time to first meaningful action
* **Clock start:** when the mission workspace is visible and its relevant controls are usable, i.e. after the briefing and "Begin mission". The briefing is not timed.
* `t_first_meaningful_s` ends at the **first deliberate, task-relevant selection**, or a deliberate valid Execute/Submit with the defaults if no selection precedes it.
* `t_first_execution_s` ends at the **first Execute / Measure / Submit / Run**. It may coincide with the first meaningful action.
* Qualifying actions per mission:

| task | qualifying meaningful action |
|---|---|
| A2 | choosing a measurement basis or a shot count |
| D1 | placing (or removing) a sentinel on a qubit |
| M2 | choosing a calibration share |
| C3, C5 | selecting a correction edge (a circle on the lattice) |
| C6 | choosing a code distance |
| N1 | choosing a subsystem strategy (sentinel layout, mitigation strategy or shot allocation, code distance) or a resource |
| any | a deliberate Execute/Submit with the default settings |

* Not meaningful: scrolling, opening the hint, opening details, hovering, navigating tabs, clicking a control and immediately undoing it while saying it was a mistake. If intent is unclear, the facilitator may ask "what did you mean to do there?" without suggesting an answer, and note the reply.
* If the time was not observed, leave it **blank** and say why in `notes`. Never enter 0 for a missing time.

### B. Reasoned strategy revision after a result
* Standard follow-up, asked after a result the participant could act on (any mission row): *"What in the result would make you change your strategy? What would you change, and what effect do you expect?"*
* Scoring (`strategy_revision_score`):
  * **0** — the proposed revision has no coherent connection to the actual feedback, or contradicts it;
  * **1** — the participant mentions relevant feedback, but the proposed change or the expected effect stays vague;
  * **2** — the participant names a specific reported metric or unmet condition and proposes a targeted change with a coherent expected effect.
* If there is no revision opportunity (the task was time-limited before a result, or not reached), leave the score blank and explain why. Do **not** penalise a participant because the first strategy already succeeded: ask the question anyway as "what would you change if the target were stricter?"; if that hypothetical is used, say so in `notes`.
* Record the participant's answer and the revision they actually made **verbatim** in `verbatim_response` / `notes`. Do not rewrite it into a better explanation.

### C. Acceptance versus conditional fidelity
* Standard prompt, asked on the **D1** row after the participant's first D1 result: *"The result reports 96% fidelity for kept shots and 60% acceptance. Out of approximately 100 raw runs, how many were kept? What happened to the other 40? Does 96% describe all 100 runs?"* (Use these numbers as stated, even if the participant's own run showed others; they are the prompt, not a result.)
* Expected interpretation: about 60 runs are kept and about 40 are rejected by the acceptance rule; the 96% describes how close the **post-selected (kept)** state is to the ideal one, not all raw runs. Rejection alone does not establish that every discarded run was damaged — "all 40 rejected runs were definitely wrong" is **not** a correct answer.
* Scoring (`acceptance_fidelity_score`):
  * **0** — confuses acceptance with fidelity, or gives an incompatible explanation;
  * **1** — explains the kept/rejected split correctly but misses the conditional meaning of the fidelity;
  * **2** — explains both quantities correctly and does not infer that every rejected run was necessarily wrong.
* Accept equivalent plain-language explanations; specialist vocabulary is not required.

### D. Clean syndrome versus logical success
* Standard prompt, asked on the **C3** row (and again on the **C5** row if the probe was reached): *"If all syndrome alarms disappear after your correction, does that guarantee the logical information survived? Explain using the example you just saw."*
* Scoring (`syndrome_logical_score`):
  * **0** — claims that a clean syndrome guarantees logical success, or gives an incompatible explanation;
  * **1** — recognises that a logical failure can remain, but cannot explain why;
  * **2** — explains that different error/correction patterns can give the same syndrome while differing by a logical operation. Accept an equivalent plain-language explanation.

### E. Help and abandonment per mission
For every task row record: `participant_id`, `task_id`, `mission_id` (mission rows only), `status`, `stop_reason`, `total_time_s` (from the clock start defined in A to the task's end or stop), both first-action times, `hint_opened`, `sci_details_opened`, `facilitator_help_count`, and `stuck_reason` (what blocked progress, in the facilitator's words, e.g. "did not find the Execute button", "thought the X basis was a gate"). Record the point and reason of any `Drop`.

## How the log is filled
* **One row per participant × task** in [`playtest_session_log_template.csv`](playtest_session_log_template.csv). The template is prefilled with identifiers only: P01–P08 × A2, D1, M2, C3, C5, C6, N1, T8, T9, POST (80 rows); `mission_id` is filled on the seven mission rows and blank on T8, T9 and POST.
* Which rows receive which rubric score:
  * `strategy_revision_score` — on any mission row (A2, D1, M2, C3, C5, C6, N1) where a revision opportunity was observed;
  * `acceptance_fidelity_score` — on the **D1** row;
  * `syndrome_logical_score` — on the **C3** row and, if reached, the **C5** row;
  * **POST** holds the final follow-up: the questionnaire answers (as `Q1=4; Q2=right; …` in `notes`), the participant's one-sentence explanations of detection, mitigation and correction (verbatim in `verbatim_response`), and any rubric re-asked at the end (state which in `notes`).
* Scores are `0`, `1` or `2`, entered only after observation. `hint_opened` and `sci_details_opened` are `Y` or `N`, entered only after observation. `facilitator_help_count` is a non-negative integer counted under the rule above. Times are whole seconds. **Blank means missing/not observed, never zero.**
* Use valid CSV quoting: a cell that contains a comma, a double quote or a line break is wrapped in double quotes, and a double quote inside it is doubled (`"she said ""wait"", then clicked"`). Spreadsheet tools do this automatically when the file is saved as CSV.

## Questions after the session (POST row; 1 = strongly disagree … 5 = strongly agree, plus a free comment)
1. I understood what I was supposed to do in each mission.
2. The difficulty was right (too easy / right / too hard — per pillar).
3. I could find my way around the map and menus.
4. The screens were clear; nothing felt cluttered.
5. The text was short enough; the mathematics was readable.
6. Explain detection, mitigation and correction in one sentence each. (Record the sentences verbatim.)
7. The sound was pleasant / optional / not distracting (if enabled).
8. What would you change first?

## Reporting
Summarise counts per task (S / H / F / Drop / time-limited / not reached) and the rubric score distributions with *n* stated, list the usability problems found (where, how many participants, what blocked them) and quote only real responses. Results from fewer than five participants are anecdotal and must be labelled so. Do **not** report means of rubric scores as learning outcomes, and do not claim educational effectiveness from this protocol.
