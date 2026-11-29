// Release 1.0 screenshots of the production build (real captures, scripted clicks). Usage:
//   npm run build && npx vite preview --port 4173 &   node e2e/screenshots_release1.cjs [baseUrl] [outDir]
// then: python scripts/screenshots_to_webp.py <outDir> docs/screenshots/release1
const fs = require("fs");
const path = require("path");
const browsers = require("./browsers.cjs");
const { loadData } = require("./common.cjs");

(async () => {
  const base = process.argv[2] || "http://127.0.0.1:4173/";
  const out = process.argv[3] || path.resolve(__dirname, "../../results/screenshots_release1");
  fs.mkdirSync(out, { recursive: true });
  const data = loadData();
  const browser = await browsers.launch();
  const issues = [];
  // a save with everything before the mission open (attempts 0: the original scenario), some stars for the map
  const save = (except = [], stars = {}) => JSON.stringify({ schema: "qta6.save/2", failures: {}, difficulty: "beginner", tutorial_done: true,
    completed: Object.fromEntries(data.missions.filter((m) => !except.includes(m.id)).map((m) => [m.id, { best_score: stars[m.id] ?? 100, attempts: 0 }])) });
  const page = async (s, viewport = { width: 1440, height: 900 }) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => issues.push(String(e)));
    await p.addInitScript((sv) => { sessionStorage.setItem("qta6.intro.seen", "1"); if (sv) localStorage.setItem("qta6.save", sv); localStorage.setItem("qta6.crisis.best", "11"); }, s);
    await p.goto(base);
    await p.waitForSelector("nav[aria-label='Main menu']");
    return { p, ctx };
  };
  const open = async (p, id) => {
    await p.getByRole("button", { name: /^Continue$/ }).click();
    const m = data.missions.find((x) => x.id === id), d = data.districts.find((x) => x.id === m.district);
    await p.getByRole("tab", { name: new RegExp(`^${d.name}`) }).click();
    await p.locator(`[data-mission="${id}"]`).click();
    await p.getByRole("button", { name: /Begin mission/ }).click();
  };
  const shot = async (p, name, full = false) => { await p.waitForTimeout(700); await p.screenshot({ path: path.join(out, `${name}.png`), fullPage: full }); };

  { const { p, ctx } = await page(save([], { A1: 100, A2: 96, A3: 70, D1: 91.6, M2: 99.8 })); await shot(p, "01_main_menu");
    await p.getByRole("button", { name: /^Continue$/ }).click(); await shot(p, "02_city_map_progression"); await ctx.close(); }
  { const { p, ctx } = await page(save(["A2"])); await open(p, "A2");
    await p.locator("input[name=basis]").nth(1).check(); await p.getByRole("button", { name: "1000", exact: true }).click(); await p.getByRole("button", { name: /Measure/ }).click();
    await p.getByRole("button", { name: /Adjust strategy/ }).click(); await p.getByRole("button", { name: "10000", exact: true }).click(); await p.getByRole("button", { name: /Measure/ }).click();
    await shot(p, "03_measurement_bloch", true); await ctx.close(); }
  { const { p, ctx } = await page(save(["A5"])); await open(p, "A5");
    await p.getByRole("button", { name: /^gate H:/ }).click(); await p.getByRole("gridcell", { name: /^slot 1 on q0:/ }).click();
    await p.getByRole("button", { name: /^gate CNOT:/ }).click(); await p.getByRole("gridcell", { name: /^slot 2 on q0:/ }).click(); await p.getByRole("button", { name: /^gate CNOT:/ }).click();
    await p.getByRole("button", { name: /Run circuit/ }).click(); await shot(p, "04_circuit_workshop"); await ctx.close(); }
  { const { p, ctx } = await page(save(["D1"])); await open(p, "D1");
    await p.getByLabel("toggle sentinel on qubit 0").click(); await p.getByLabel("toggle sentinel on qubit 2").click();
    await p.locator("summary", { hasText: "Fault lab" }).click(); await p.getByLabel("on wire").selectOption("1");
    for (let i = 0; i < 3; i++) await p.getByRole("button", { name: /^Next/ }).click();
    await p.addStyleTag({ content: "header, .hud { position: static !important; }" }); await p.locator(".fault-lab").scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
    await p.locator(".fault-lab").screenshot({ path: path.join(out, "05_fault_lab.png") }); await ctx.close(); }
  { const { p, ctx } = await page(save(["C5"])); await open(p, "C5");
    const trap = data.missions.find((m) => m.id === "C5").reference.instances[0].paths.trap.edges;
    for (const e of trap) await p.locator(`[data-edge="${e}"]`).click();
    await p.getByRole("button", { name: /^Submit$/ }).click(); await p.addStyleTag({ content: "header, .hud { position: static !important; }" }); await p.locator(".residual-compare").scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
    await p.locator(".residual-compare").screenshot({ path: path.join(out, "06_logical_trap_residuals.png") }); await ctx.close(); }
  { const { p, ctx } = await page(save(["M8"])); await open(p, "M8");
    await p.getByRole("radio", { name: "PEC with a freshly learned noise model", exact: true }).check(); await p.getByRole("radio", { name: "4,000 shots", exact: true }).check();
    await p.getByRole("button", { name: /^Execute$/ }).click(); await shot(p, "07_pec_budget", true); await ctx.close(); }
  { const { p, ctx } = await page(save()); await p.getByRole("button", { name: /Crisis mode/ }).click(); await p.getByRole("button", { name: /Run round 1/ }).waitFor();
    await p.getByRole("button", { name: /Run round 1/ }).click(); await shot(p, "08_crisis_mode"); await ctx.close(); }
  { const { p, ctx } = await page(save(["D1"])); await open(p, "D1");
    await p.getByLabel("toggle sentinel on qubit 0").click(); await p.getByLabel("toggle sentinel on qubit 2").click(); await p.getByRole("button", { name: /^Execute$/ }).click();
    await p.getByRole("button", { name: /^(Complete mission|End attempt)$/ }).click(); await p.locator(".perf").waitFor(); await shot(p, "09_result_stars_summary"); await ctx.close(); }
  { const { p, ctx } = await page(save(["N1"])); await open(p, "N1"); await p.locator(".diagnosis").scrollIntoViewIfNeeded(); await shot(p, "10_quantum_meltdown_diagnosis"); await ctx.close(); }
  { const { p, ctx } = await page(save(["A6"])); await open(p, "A6");
    await p.getByRole("radio", { name: "Hahn echo (1 pi pulse)", exact: true }).check(); await p.getByRole("radio", { name: "20 µs", exact: true }).check();
    await p.getByRole("button", { name: /^Execute$/ }).click(); await shot(p, "11_decoherence_control_room", true); await ctx.close(); }
  { const { p, ctx } = await page(save([], { A1: 100, A2: 96 }), { width: 390, height: 844 }); await p.getByRole("button", { name: /^Continue$/ }).click(); await shot(p, "12_mobile_map"); await ctx.close(); }

  await browser.close();
  console.log(JSON.stringify({ out, files: fs.readdirSync(out).length, page_errors: issues }));
  process.exit(issues.length ? 1 : 0);
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
