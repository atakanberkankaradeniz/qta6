# Deployment (GitHub Pages)

Target URL: **https://mnoxu.github.io/qta6/** — **status: DEPLOYED** (28 Nov 2026). Pages source is "GitHub Actions"; `pages.yml` rebuilds, tests and redeploys on every push to `main`. Checked after the first deploy: HTTP 200 for the page and `data/campaign.json`, and in headless Chromium the game loads and the Quick Demo opens with 0 page errors and 0 failed requests.

## What is prepared

* **Static build** — `cd frontend && npm ci && npm run build` writes `frontend/dist/` (≈ 4.7 MB raw, 0.74 MB gzip). `vite.config.ts` uses `base: "./"`, `index.html` references assets relatively, the campaign is fetched from `data/campaign.json`
  (no leading slash), the favicon and bundled fonts are relative; nothing assumes hosting at `/`. There is no router, so reloads and deep paths are not an issue. Research links in the Codex are absolute GitHub URLs (the `research/` folder is not deployed).
* **Works without FastAPI** — the 29-mission campaign is fully static. The API is probed only when the **Sandbox is opened**, and only on `localhost`/`127.0.0.1` (playing never makes an `/api/` request: unit-tested); on other hosts (github.io) no request is made and the sandbox explains how to run the API locally and lets the player type its address (`http://127.0.0.1:8000`).
  The API allows the Pages origin and answers Chrome's private-network preflight so a hosted page can use a sandbox the player runs locally (`test_cors_allows_the_local_dev_and_pages_origins_only…`).
* **Verified under a sub-path** — `frontend/e2e/subpath.cjs` serves `dist` at `/quantumgrad/` from a non-local host name, with 404 for everything outside the prefix: A1 is played, the page reloaded, fonts loaded; **0 requests outside the prefix, 0 failed requests, 0 page errors**.
* **Offline use after the build** — no external font, image, script or analytics request exists; the whole game (intro, art, audio, campaign) is served from the same origin. It is not a PWA (no service worker), so a cold start still needs the files from a server or `file` copy of the folder behind a static server.
* **Workflows** — `.github/workflows/ci.yml` (Python tests + smoke benchmark + schema-validated export; frontend type check + tests + build; **browser** job with all Playwright audits) is separate from `.github/workflows/pages.yml`, which type-checks, tests, builds, verifies
  `dist/data/campaign.json`, and publishes **only that validated build**.

## How it was enabled

Pages was switched to the GitHub Actions source once, from a terminal with the owner's GitHub CLI login:

```bash
gh api -X POST repos/mnoxu/qta6/pages -f build_type=workflow
```

(equivalently: Settings → Pages → Build and deployment → Source: "GitHub Actions"). There is no `PAGES_ENABLED` gate any more: every push to `main` deploys.

## Local equivalents

```bash
cd frontend && npm ci && npm run build && npm run preview     # production build on http://127.0.0.1:4173/
node e2e/subpath.cjs                                            # sub-path simulation (needs `npm run build` first)
```

## Portable archive and notebook (the fallbacks that exist today)

* `python scripts/make_release.py` packs `frontend/dist` into `release/QTA6-v1.0-static.zip` (about 730 kB, 40 files; deterministic: the same build gives the same SHA-256) with `START_HERE.txt`, a stdlib `serve.py`, `THIRD_PARTY_NOTICES.txt` (KaTeX, React, the four font families) and `VERSION.txt` (source commit). The verified copy is committed as `submission/release/QTA6-v1.0-static.zip` with its `.sha256`.
* Extract, then `python3 -m http.server 8080` (Windows `py -m http.server 8080`) and open <http://localhost:8080/>. **Opening `index.html` directly from disk (`file://`) does not work**: the app loads its data with `fetch` and its code as ES modules, which browsers refuse for `file://` origins (see `phase5_release_validation.md` for the observed behaviour). The page also runs from a sub-path.
* It was extracted into an empty directory, served with the documented command and played in real browsers: `phase5_release_validation.md`.
* No GitHub Release is published (creating one needs repository-write permissions this session does not have); the archive lives in the repository.
* Runnable fallback without a browser: `notebooks/qta6_scientific_demo.ipynb`.
