# Release 1.0 validation (29 November 2026)

Observed outcomes of the final release checklist. Nothing here is estimated; a check that did not run is listed as not run.

| item | value |
|---|---|
| Baseline (`BASELINE_COMMIT`) | `fd693e5` — the import of the team's original release into this repository (the original upstream history, `emreq3/quantumgrad` at `428858d`, is not in this repository; `fd693e5` contains its files unchanged except the deployment workflow gate, the e2e runner's vite launch and one machine-specific line in `requirements-lock.txt`, none of which affects scientific results) |
| Verified source commit (`SOURCE_COMMIT`) | `4393703bffeccd5749511ded318498f92df37411` |
| Environment | Windows 10 (10.0.19045), Python 3.12.0 (venv from `requirements-lock.txt`), Node 24.15.0, npm 12.0.2 |
| Campaign data | rebuilt on ubuntu-latest by `.github/workflows/regenerate-data.yml` (run 46194874105); on the 29 original missions every scientific value equals the baseline (only a wall-clock decode time differs) |

## Results
| step | command | outcome |
|---|---|---|
| 1 | `python scripts/generate_ts_types.py --check` | "generated contract up to date (3 files)", exit 0 |
| 2 | `python -m pip install --dry-run -r requirements-lock.txt` / `python -m pip check` | resolution succeeds (all requirements already satisfied in the venv), exit 0 / "No broken requirements found." |
| 3 | `python -m qta6.cli doctor` | all three engine checks "ok" |
| 4 | `pytest -o addopts="" -q -p no:warnings` | **326 passed**, 0 failed, 0 skipped |
| 5 | `python scripts/compare_results.py fd693e5 --benchmarks-only` | 5 protected benchmark files, 15 923 leaves, **0 differences** (IDENTICAL); tests show the mode detects an altered value and a missing protected file, excludes the campaign data and rejects unknown arguments |
| 5 | campaign / schema / scoring | the full comparison (without `--benchmarks-only`) reports the campaign as DIFFERENT, as intended: grading (scores, goals, efficiency, verdicts, resource use), condition values, new fields (fault-lab data, residual paths, variants index, x-checks), seven new missions, N1's title and texts. A field-by-field check of the raw scientific values of the 29 original missions against the baseline found no difference except `decode_us_per_shot` (wall-clock) |
| 6 | `npm ci`, `npm run typecheck`, `npm test`, `npm run build` | 0 vulnerabilities; 0 type errors; **226 tests passed** (19 files); build succeeded |
| 6 | `npm run e2e` — Chromium 153 | **11 / 11 audits pass** (campaign: all 36 missions played, 0 raw-LaTeX states; demo; opening; N1 paths; math; keyboard; responsive; axe; accessibility tree; audio; sub-path) |
| 6 | `QTA6_BROWSER=webkit npm run e2e` — WebKit 26.6 | 8 / 11 pass. **opening**, **a11y_tree** and **audio** fail. The same three audits fail on the baseline build in the same WebKit on this machine (audio: no AudioContext is created; a11y_tree: the same three "main menu" problems; opening: "starts at once" failed in 2 of 4 baseline runs and 2 of 6 runs of this release) — an environment limitation of Playwright's WebKit on Windows, not a change of this release |
| 6 | Firefox | **not run locally**: the Playwright Firefox download timed out three times (blocked). The CI workflow runs the audits in Chromium, Firefox and WebKit on Linux; see its result for the pushed commit |
| 7 | `python scripts/make_release.py`, copy, `sha256sum -c` | `QTA6-v1.0-static.zip` 1 000 kB, 48 files, sha256 `fa9cb779e5e67518775d34a12b791844a16fcef289de5c65d18bb156928df507`: **OK** (the `.sha256` file is now written with LF line endings; with CRLF `sha256sum -c` could not find the file) |
| 7 | extracted package smoke test | served by `python -m http.server` from a clean directory: menu loads, `data/campaign.json` loads, A1 opens and executes, **0 API requests, 0 page errors**; `VERSION.txt` names `4393703…`; `data/campaign.json` and `data/crisis.json` are byte-identical to the build input |
| 7 | `python scripts/make_manifest.py --verified-commit 4393703…` | 47 files listed; existence, byte size and SHA-256 verified for **47 / 47, 0 failed**; the manifest does not list itself |

## Not done, or only a person can do
* **No human playtest** has been run; the protocol and the empty log template are ready.
* **IQM Resonance accounts** for every team member and the team's own contributions in the README: team actions.
* **Licence**: not chosen by the owner (none declared).
* The write-up PDF/LaTeX, the presentation and the demo video in `submission/` were produced for the earlier 29-mission build; they do not show release 1.0's additions and the PDF/slides still print the earlier repository URL.
* Firefox was not run locally (see above).
