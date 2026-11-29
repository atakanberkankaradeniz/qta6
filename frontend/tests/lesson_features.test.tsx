// Lesson links, N1 Blind Diagnosis, A5 measurement bases and C12 correlated pair errors.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import App from "../src/App";
import { consistent, decide, emptyBlind, measure, verdict, type BlindState } from "../src/blindDiagnosis";
import { basisProbabilities, parity, simulate, type C, type Gate } from "../src/circuitSim";
import { LESSON_KEY, lessonUrl, parseLesson, sampleCount } from "../src/lessonLink";
import { WARM_TIMEOUT_MS, warmLazyModules } from "./warm";
beforeAll(async () => { await warmLazyModules(); }, WARM_TIMEOUT_MS);

const data = JSON.parse(readFileSync(resolve(process.cwd(), "public/data/campaign.json"), "utf8"));
const mission = (id: string) => data.missions.find((m: any) => m.id === id);
const campaignSave = JSON.stringify({ schema: "qta6.save/2", failures: {}, difficulty: "beginner", tutorial_done: true, completed: { A1: { best_score: 88, attempts: 2 } } });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { window.history.replaceState(null, "", "/"); });

async function openLesson(search: string) {
  window.history.replaceState(null, "", `/${search}`);
  render(<App initialData={data} skipIntro />);
  fireEvent.click(await screen.findByRole("button", { name: /Begin mission/ }));
  await screen.findByRole("region", { name: "Mission status" });
}

describe("lesson links", () => {
  it("parse and build round-trip; bad values fall back to the original scenario and the first sample", () => {
    expect(parseLesson("?lesson=C5&variant=2&sample=2")).toEqual({ mission: "C5", variant: 2, sample: 2 });
    expect(parseLesson("?lesson=C5")).toEqual({ mission: "C5", variant: 0, sample: 1 });
    expect(parseLesson("?lesson=C5&variant=-1&sample=abc")).toEqual({ mission: "C5", variant: 0, sample: 1 });
    expect(parseLesson("?lesson=<script>")).toBeNull();
    expect(parseLesson("")).toBeNull();
    const url = lessonUrl("https://example.org/qta6/?x=1#top", { mission: "C5", variant: 3, sample: 2 });
    expect(url).toBe("https://example.org/qta6/?lesson=C5&variant=3&sample=2");
    expect(parseLesson(new URL(url).search)).toEqual({ mission: "C5", variant: 3, sample: 2 });
    expect(sampleCount(mission("C5"))).toBe(2);
    expect(sampleCount(mission("N1"))).toBe(3);
  });

  it("a fresh browser opens C5 directly on the linked syndrome; progress stays in the tab session", async () => {
    await openLesson("?lesson=C5&sample=2");
    expect(screen.getByRole("button", { name: /^instance 2/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^instance 1/ })).toHaveAttribute("aria-pressed", "false");
    expect(JSON.parse(localStorage.getItem("qta6.save") ?? "{}").completed ?? {}).toEqual({}); // the campaign gained nothing
    expect(sessionStorage.getItem(LESSON_KEY)).not.toBeNull();
  });

  it("a browser with a campaign save opens the same syndrome and the campaign save is not touched", async () => {
    localStorage.setItem("qta6.save", campaignSave);
    await openLesson("?lesson=C5&sample=2");
    expect(screen.getByRole("button", { name: /^instance 2/ })).toHaveAttribute("aria-pressed", "true");
    const after = JSON.parse(localStorage.getItem("qta6.save")!), before = JSON.parse(campaignSave);
    expect([after.completed, after.failures]).toEqual([before.completed, before.failures]);
  });
});

describe("N1 Blind Diagnosis", () => {
  const blind = mission("N1").ui.blind;
  const refs = mission("N1").reference.blind_cases;
  it("every incident is identified by any two measurements, never by the symptoms alone", () => {
    for (const c of blind.cases) {
      const truth = refs.find((r: any) => r.id === c.id).dominant;
      expect(consistent(blind, c, [])).toHaveLength(3);
      const ids = blind.measurements.map((m: any) => m.id);
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) expect(consistent(blind, c, [ids[i], ids[j]])).toEqual([truth]);
    }
  });
  it("a third measurement is refused; a wrong diagnosis is told which measurement separates it from the truth", () => {
    let s: BlindState = emptyBlind();
    for (const id of ["core_benchmark", "readout_calibration"]) s = measure(s, id, 2) as BlindState;
    expect(measure(s, "memory_test", 2)).toMatch(/Only 2 measurements/);
    const c = blind.cases[2]; // memory incident
    const v = verdict(blind, c, refs[2], decide(s, "core", "core") as BlindState);
    expect(v.correct).toBe(false);
    expect(v.separating.map((x) => x.id).sort()).toEqual(["core_benchmark", "memory_test"]);
    expect(v.separating.find((x) => x.id === "core_benchmark")!.made).toBe(true);
  });
  it("in the game: readings and the answer stay hidden until measured / decided; the third Measure button is disabled", async () => {
    await openLesson("?lesson=N1&sample=2"); // incident 2
    const c = blind.cases[1], truth = refs[1].dominant;
    const box = () => document.querySelector(".blind") as HTMLElement;
    expect(box()).not.toBeNull();
    const text = () => box().textContent ?? "";
    for (const r of Object.values<any>(c.results)) expect(text()).not.toContain(r.display);
    expect(text()).not.toMatch(/true fault|— out of spec|— in spec/);
    expect(screen.getByRole("button", { name: /Continue/ })).toBeDisabled();
    fireEvent.click(within(document.querySelector('[data-measurement="core_benchmark"]') as HTMLElement).getByRole("button", { name: /Measure/ }));
    expect(text()).toContain(c.results.core_benchmark.display);
    expect(text()).not.toContain(c.results.readout_calibration.display);
    fireEvent.click(within(document.querySelector('[data-measurement="memory_test"]') as HTMLElement).getByRole("button", { name: /Measure/ }));
    expect(within(document.querySelector('[data-measurement="readout_calibration"]') as HTMLElement).getByRole("button", { name: /Measure/ })).toBeDisabled();
    expect(text()).toMatch(/No measurements left/);
    expect(text()).not.toContain(c.results.readout_calibration.display);
    expect(text()).not.toMatch(/true fault/);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Dominant fault" })).getAllByRole("radio")[Object.keys(blind.diagnoses).indexOf(truth)]);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Intervene first on" })).getAllByRole("radio")[Object.keys(blind.diagnoses).indexOf(truth)]);
    fireEvent.click(screen.getByRole("button", { name: "Decide" }));
    expect(text()).toMatch(/true fault/);
    expect(text()).toContain(blind.diagnoses[truth]);
    expect(screen.getByRole("button", { name: /Continue/ })).toBeEnabled();
  });
});

describe("A5: four Bell states, ZZ and XX bases (conformance with Qiskit)", () => {
  const a5 = mission("A5");
  const expected: Record<string, [number, number]> = { phi_plus: [1, 1], phi_minus: [1, -1], psi_plus: [-1, 1], psi_minus: [-1, -1] };
  it("the browser's <ZZ>, <XX> of every target equal the expected table and Qiskit's exported values", () => {
    a5.ui.instances.forEach((inst: any, i: number) => {
      const t = inst.target as C[];
      const zz = parity(basisProbabilities(t, "zz")), xx = parity(basisProbabilities(t, "xx"));
      expect([Math.round(zz), Math.round(xx)]).toEqual(expected[inst.target_name]);
      expect(zz).toBeCloseTo(a5.reference.instances[i].parities.zz, 12);
      expect(xx).toBeCloseTo(a5.reference.instances[i].parities.xx, 12);
    });
    expect(a5.ui.instances.map((i: any) => i.target_name)).toEqual(["phi_plus", "psi_plus", "phi_minus", "psi_minus"]);
  });
  it("on every random circuit the browser's parities equal Qiskit's", () => {
    for (const v of data.circuit_vectors) {
      const psi = simulate(v.gates as Gate[]);
      expect(parity(basisProbabilities(psi, "zz"))).toBeCloseTo(v.parities.zz, 12);
      expect(parity(basisProbabilities(psi, "xx"))).toBeCloseTo(v.parities.xx, 12);
    }
  });
  it("Phi+ and Phi- share the Z histogram and differ in the X basis: equal outcomes against opposite ones", () => {
    const [pp, pm] = ["phi_plus", "phi_minus"].map((n) => a5.ui.instances.find((i: any) => i.target_name === n).target as C[]);
    basisProbabilities(pp, "zz").forEach((p, k) => expect(p).toBeCloseTo(basisProbabilities(pm, "zz")[k], 12));
    expect(basisProbabilities(pp, "xx").map((p) => Math.round(p * 100) / 100)).toEqual([0.5, 0, 0, 0.5]);
    expect(basisProbabilities(pm, "xx").map((p) => Math.round(p * 100) / 100)).toEqual([0, 0.5, 0.5, 0]);
  });
  it("gate limits belong to the target: 4 for |Psi->, 3 for the others; the basis change costs no gate", () => {
    expect(a5.ui.instances.map((i: any) => i.max_gates)).toEqual([3, 3, 3, 4]);
    const sol = a5.reference.instances[3].solution as Gate[];
    expect(sol).toHaveLength(4);
    expect(parity(basisProbabilities(simulate(sol), "xx"))).toBeCloseTo(-1, 12);
  });
});

describe("C12 Twin Errors", () => {
  const c12 = mission("C12");
  it("the decoder comparison shown in the game is the simulation's", () => {
    const res = c12.reference.decoder_results;
    for (const o of Object.values<any>(c12.outcomes)) {
      for (const row of o.comparison.rows) {
        const key = `${row[0].replace("device ", "")}|${row[1] === "pair-aware" ? "correlated" : "independent"}`;
        expect([row[2], row[3]]).toEqual([res[key].failures, res[key].shots]);
        expect(row[5]).toEqual(res[key].wilson95);
      }
    }
  });
  it("in the game: syndrome records, then device + evidence + decoder; the result shows failures, runs and the 95% interval", async () => {
    await openLesson("?lesson=C12");
    expect(screen.getByRole("img", { name: /Device 1:/ })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Syndrome statistics per device" })).toBeInTheDocument();
    const [dev, ev, dec] = c12.reference.winning_keys[0].split("|");
    const pickIn = (group: string, label: RegExp) => fireEvent.click(within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name: label }));
    pickIn("1 · Which device has correlated errors?", new RegExp(`device ${dev}`));
    pickIn("2 · Which observation supports it?", new RegExp(c12.ui.dims.evidence.find((o: any) => o.value === ev).label.slice(0, 12).replace(/[()]/g, ".")));
    pickIn("3 · Decoder for that device", dec === "correlated" ? /Pair-aware/ : /Independent/);
    fireEvent.click(screen.getByRole("button", { name: /Execute/ }));
    const table = await screen.findByRole("table", { name: "Decoder comparison" });
    expect(within(table).getAllByRole("row")).toHaveLength(5);
    expect(table.textContent).toContain(String(c12.reference.decoder_results[`${dev}|correlated`].failures));
  });
});
