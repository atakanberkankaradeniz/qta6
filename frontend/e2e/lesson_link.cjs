// Lesson link, end to end on the production build: a facilitator builds a C5 link (verified variant 3, syndrome 2) in Settings; two players
// open it, one in a fresh browser and one with a campaign save. Both must start on the same syndrome (the variant's, not the original's),
// try different corrections, and the campaign save must be unchanged. Usage: node e2e/lesson_link.cjs [baseUrl]
const fs = require("fs");
const path = require("path");
const browsers = require("./browsers.cjs");

const base = process.argv[2] || "http://127.0.0.1:4173/";
const VARIANT = 3, SAMPLE = 2;
const variants = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../public/data/variants/quantum_core.json"), "utf8")).missions.C5;
const campaign = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../public/data/campaign.json"), "utf8"));
const v = variants[VARIANT - 1];
const expected = [...v.ui.instances[SAMPLE - 1].events].sort((a, b) => a - b);
const original = [...campaign.missions.find((m) => m.id === "C5").ui.instances[SAMPLE - 1].events].sort((a, b) => a - b);
const paths = v.reference.instances[SAMPLE - 1].paths;
const SAVE = JSON.stringify({ schema: "qta6.save/2", failures: {}, difficulty: "beginner", tutorial_done: true, completed: { A1: { best_score: 88, attempts: 2 }, C3: { best_score: 70, attempts: 1 } } });

const fail = [];
const check = (ok, msg) => { if (!ok) fail.push(msg); console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); };

(async () => {
  const browser = await browsers.launch();
  const errors = [];
  const newPage = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(String(e)));
    if (init) await p.addInitScript(init.fn, init.arg);
    return { ctx, p };
  };

  // facilitator: Settings -> Lesson link
  const t = await newPage({ fn: () => sessionStorage.setItem("qta6.intro.seen", "1") });
  await t.p.goto(base);
  await t.p.getByRole("button", { name: "Open settings" }).click();
  await t.p.locator("#lesson-mission").selectOption("C5");
  await t.p.locator("#lesson-variant").selectOption(String(VARIANT));
  await t.p.locator("#lesson-sample").selectOption(String(SAMPLE));
  const link = await t.p.locator("#lesson-url").inputValue();
  check(new URL(link).search === `?lesson=C5&variant=${VARIANT}&sample=${SAMPLE}`, `facilitator link: ${link}`);
  await t.ctx.close();

  const play = async (label, init, edges) => {
    const s = await newPage(init);
    await s.p.goto(link);
    await s.p.getByRole("button", { name: /Begin mission/ }).waitFor({ timeout: 30000 });
    check(await s.p.locator(".opening").count() === 0, `${label}: no opening sequence in front of the lesson`);
    check(await s.p.getByText(/Lesson \(progress kept in this tab only\)/).count() === 1, `${label}: briefing marked as a lesson`);
    await s.p.getByRole("button", { name: /Begin mission/ }).click();
    await s.p.getByRole("region", { name: "Mission status" }).waitFor();
    check(await s.p.getByRole("button", { name: new RegExp(`^instance ${SAMPLE}`) }).getAttribute("aria-pressed") === "true", `${label}: opens on syndrome ${SAMPLE}`);
    const alarms = (await s.p.$$eval('[data-alarm="1"]', (els) => els.map((e) => Number(e.getAttribute("data-node"))))).sort((a, b) => a - b);
    for (const e of edges) await s.p.locator(`[data-edge="${e}"]`).click();
    await s.p.getByRole("button", { name: /^Submit$/ }).click();
    await s.p.locator(".result-banner h2, .verdict, [role=status]").first().waitFor();
    const body = await s.p.locator("main").innerText();
    const storage = await s.p.evaluate(() => ({ save: localStorage.getItem("qta6.save"), lesson: sessionStorage.getItem("qta6.lesson.save") }));
    await s.ctx.close();
    return { alarms, body, storage };
  };

  const fresh = await play("fresh browser", null, paths.trap.edges);
  const saved = await play("browser with a campaign save", { fn: (sv) => { localStorage.setItem("qta6.save", sv); }, arg: SAVE }, paths.saves.edges);
  check(JSON.stringify(fresh.alarms) === JSON.stringify(expected), `fresh browser: alarms ${fresh.alarms} = variant ${VARIANT}'s syndrome ${expected}`);
  check(JSON.stringify(saved.alarms) === JSON.stringify(fresh.alarms), `both players start on the same syndrome (${saved.alarms})`);
  check(JSON.stringify(expected) !== JSON.stringify(original), `the variant's syndrome differs from the original scenario's (${original}), so the variant really was loaded`);
  check(/logical state is damaged/.test(fresh.body), "fresh browser tried the trap correction: alarms cleared, logical qubit lost");
  check(/Success: the syndrome is cleared and the logical qubit is preserved/.test(saved.body), "second player tried the other correction: logical qubit saved");
  const before = JSON.parse(SAVE), after = JSON.parse(saved.storage.save);
  check(JSON.stringify(after.completed) === JSON.stringify(before.completed) && JSON.stringify(after.failures) === JSON.stringify(before.failures), "campaign save unchanged by the lesson");
  check(Object.keys(JSON.parse(fresh.storage.save ?? "{}").completed ?? {}).length === 0, "fresh browser: nothing written to a campaign");
  check(!!fresh.storage.lesson && !!saved.storage.lesson, "lesson progress kept in the tab session (sessionStorage)");
  check(errors.length === 0, `no page errors ${errors.join(" | ")}`);
  await browser.close();
  console.log(JSON.stringify({ lesson_link: fail.length ? "FAIL" : "pass", failures: fail }));
  process.exit(fail.length ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
