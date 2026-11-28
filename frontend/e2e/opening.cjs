// The opening sequence in a real browser: the four posters in order, one bar (about 2.7 s) each, the real loading indicator, an immediate skip, the
// reduced-motion variant, a phone layout and the hand-off to the main menu. Timings come from an in-page MutationObserver (performance.now), not from
// polling, so they are not distorted by the test itself. Usage: node e2e/opening.cjs [baseUrl] [outJson] [shotDir]
const fs = require("fs");
const path = require("path");
const browsers = require("./browsers.cjs");
const { attachIssues } = require("./common.cjs");

const ORDER = ["bohr", "feynman", "bell", "shor"];
const OBSERVER = () => {
  window.__op = { scenes: [], removed: null, progress: [] };
  new MutationObserver(() => {
    const el = document.querySelector(".opening"), now = performance.now(), op = window.__op;
    if (el) {
      const sc = el.dataset.scene;
      if (!op.scenes.length || op.scenes[op.scenes.length - 1].id !== sc) op.scenes.push({ id: sc, t: now });
      const pb = el.querySelector("[role=progressbar]");
      if (pb) { const v = Number(pb.getAttribute("aria-valuenow")); if (!op.progress.length || op.progress[op.progress.length - 1].v !== v) op.progress.push({ v, t: now }); }
    } else if (op.scenes.length && op.removed === null) op.removed = now;
  }).observe(document, { subtree: true, childList: true, attributes: true });
};

(async () => {
  const base = process.argv[2] || "http://127.0.0.1:4173/";
  const outJson = process.argv[3] || path.resolve(__dirname, `../../results/phase5/opening_${browsers.name}.json`);
  const shotDir = process.argv[4] || null;
  const browser = await browsers.launch();
  const issues = [];
  const report = { browser: browsers.name, version: browser.version(), checks: {}, measured: {}, issues, ok: false };
  const check = (k, v) => { report.checks[k] = !!v; };
  const open = async (opts, observe = true) => {
    const ctx = await browser.newContext(opts); const page = await ctx.newPage();
    attachIssues(page, issues);
    if (observe) await page.addInitScript(OBSERVER);
    return { ctx, page };
  };
  const menuVisible = (page) => page.locator("nav[aria-label='Main menu']").isVisible();

  try {
    // ── 1. the whole sequence, desktop ─────────────────────────────────────────────────────────────────────────────────────────────────
    {
      const { ctx, page } = await open({ viewport: { width: 1280, height: 720 } });
      await page.goto(base);
      check("starts at once (no click wall)", await page.locator(".opening").count() > 0);
      await page.waitForFunction(() => window.__op && window.__op.removed !== null, null, { timeout: 30000 });
      const op = await page.evaluate(() => window.__op);
      const starts = op.scenes.map((s) => s.t), durs = starts.slice(1).map((t, i) => t - starts[i]);
      report.measured.scene_order = op.scenes.map((s) => s.id);
      report.measured.poster_seconds = durs.map((d) => +(d / 1000).toFixed(2));
      report.measured.total_seconds = +((op.removed - starts[0]) / 1000).toFixed(2);
      report.measured.progress_values = op.progress.map((p) => p.v);
      check("four posters in order: Bohr, Feynman, Bell, Shor", JSON.stringify(report.measured.scene_order) === JSON.stringify(ORDER));
      // The first poster's observed time also contains the engine's first-paint latency (about 0.6 s in headless WebKit here, several seconds on a slow
      // shared CI runner), so it gets a wide bound. The clock itself is checked on the rest of the sequence: posters 2 and 3 are one bar each and posters 2-4
      // together take three bars (8.0 s), measured from the moment poster 2 appears to the moment the opening is removed.
      const rest = (op.removed - starts[1]) / 1000;
      report.measured.three_bars_seconds = +rest.toFixed(2);
      check("the first poster lasts one bar plus the engine's first paint (2.3-7 s)", durs.length === 3 && durs[0] > 2300 && durs[0] < 7000);
      check("posters 2 and 3 last one bar each (2.3-3.2 s at 90 BPM)", durs.length === 3 && durs.slice(1).every((d) => d > 2300 && d < 3200));
      check("posters 2-4 take three bars from the screen's point of view (7.5-9.5 s)", rest > 7.5 && rest < 9.5);
      check("the sequence ends by itself after the last bar (10-16 s in total)", (op.removed - starts[0]) > 10000 && (op.removed - starts[0]) < 16000);
      check("the loading progress only ever goes up and ends full (real tasks, 4 of 4)", op.progress.length > 0 && op.progress.every((p, i) => i === 0 || p.v >= op.progress[i - 1].v) && op.progress[op.progress.length - 1].v === 4);
      await page.waitForTimeout(300);
      check("lands on the playable main menu", await menuVisible(page));
      await ctx.close();
    }
    // ── 2. immediate skip, no replay in the same session ────────────────────────────────────────────────────────────────────────────────
    {
      const { ctx, page } = await open({ viewport: { width: 1280, height: 720 } }, false);
      await page.goto(base); await page.waitForSelector(".opening"); await page.waitForTimeout(1000);
      const t0 = Date.now(); await page.keyboard.press("Escape");
      await page.waitForSelector(".opening", { state: "detached", timeout: 3000 });
      report.measured.skip_ms = Date.now() - t0;
      check("Escape skips at once (under 600 ms)", report.measured.skip_ms < 600);
      check("the menu is there after the skip", await menuVisible(page));
      await page.reload(); await page.waitForTimeout(1200);
      check("the opening is not replayed on reload in the same session", (await page.locator(".opening").count()) === 0);
      await ctx.close();
      const c2 = await open({ viewport: { width: 1280, height: 720 } }, false);
      await c2.page.goto(base); await c2.page.waitForSelector(".opening");
      await c2.page.getByRole("button", { name: /Skip opening/ }).click();
      await c2.page.waitForSelector(".opening", { state: "detached", timeout: 3000 });
      check("the Skip button works", true);
      await c2.ctx.close();
    }
    // ── 3. reduced motion ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
    {
      const { ctx, page } = await open({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
      await page.goto(base); await page.waitForSelector(".poster");
      await page.waitForTimeout(400);
      check("reduced motion: still posters (no camera animation)", await page.evaluate(() => { const bg = document.querySelector(".poster-bg"); return !!bg && getComputedStyle(bg).animationName === "none"; }));
      await page.waitForFunction(() => window.__op && window.__op.removed !== null, null, { timeout: 30000 });
      const op = await page.evaluate(() => window.__op);
      report.measured.reduced_total_seconds = +((op.removed - op.scenes[0].t) / 1000).toFixed(2);
      check("reduced motion: shorter (under 8 s) and the same four posters", report.measured.reduced_total_seconds < 8 && JSON.stringify(op.scenes.map((s) => s.id)) === JSON.stringify(ORDER));
      await ctx.close();
    }
    // ── 4. phone layout and a tap to skip ───────────────────────────────────────────────────────────────────────────────────────────────
    {
      const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: browsers.name !== "firefox" }, false);
      await page.goto(base); await page.waitForSelector(".poster"); await page.waitForTimeout(1500);
      const geo = await page.evaluate(() => { const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
        return { fig: r(".poster-fig svg"), name: r(".pt-name"), foot: r(".opening-foot"), vw: innerWidth, vh: innerHeight, over: document.documentElement.scrollWidth - innerWidth }; });
      check("phone: the portrait is horizontally inside the screen (the slow camera may bleed the shoulders off the bottom edge)", geo.fig && geo.fig.l >= -0.06 * geo.vw && geo.fig.r <= geo.vw * 1.06);
      check("phone: the title is readable inside the screen and above the portrait", geo.name && geo.name.l >= 0 && geo.name.r <= geo.vw && geo.name.b <= geo.fig.t + geo.fig.b * 0.35);
      check("phone: no horizontal overflow", geo.over <= 0);
      await page.touchscreen.tap(200, 300);
      await page.waitForSelector(".opening", { state: "detached", timeout: 3000 });
      check("phone: a tap skips", true);
      await ctx.close();
    }
    // ── 5. screenshots of every poster (optional) ────────────────────────────────────────────────────────────────────────────────────────
    if (shotDir) {
      fs.mkdirSync(shotDir, { recursive: true });
      for (const [tag, vp, mobile] of [["desktop", { width: 1280, height: 720 }, false], ["phone", { width: 390, height: 844 }, true]]) {
        const { ctx, page } = await open({ viewport: vp, hasTouch: mobile, deviceScaleFactor: 2 }, false);
        await page.goto(base); const t0 = Date.now();
        for (const [i, t] of [1.35, 4.0, 6.7, 9.4].entries()) { const w = t * 1000 - (Date.now() - t0); if (w > 0) await page.waitForTimeout(w); await page.screenshot({ path: `${shotDir}/opening_${i + 1}_${ORDER[i]}_${tag}.png` }); }
        await ctx.close();
      }
    }
    report.ok = Object.values(report.checks).every(Boolean) && issues.length === 0;
  } catch (e) { report.error = String(e).split("\n")[0]; }
  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report));
  await browser.close();
  process.exit(report.ok ? 0 : 1);
})();
