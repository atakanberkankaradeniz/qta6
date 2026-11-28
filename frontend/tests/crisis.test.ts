import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkCrisisPlan, playCrisisRound, startCrisis } from "../src/crisis";

const data = JSON.parse(readFileSync(resolve(process.cwd(), "public/data/crisis.json"), "utf8"));

describe("crisis mode: cross-language conformance with qta6.game.crisis", () => {
  it("every exported plan sequence replays to the same operational districts and credits", () => {
    expect(data.vectors.length).toBeGreaterThanOrEqual(10);
    for (const v of data.vectors) {
      let st = startCrisis(data);
      for (const step of v.steps) {
        expect(checkCrisisPlan(data, st, step.plan)).toBeNull();
        const r = playCrisisRound(data, st, step.plan);
        expect(r.result.operational).toEqual(step.result.operational);
        expect(r.result.credits).toBeCloseTo(step.result.credits, 6);
        st = r.state;
      }
      expect(st.operational).toBe(v.final.operational);
      expect(st.credits).toBeCloseTo(v.final.credits, 5);
    }
  });

  it("the solver's plan wins in the browser too, and the all-maximum plan is refused", () => {
    let st = startCrisis(data);
    for (const p of data.solver.plan) st = playCrisisRound(data, st, p).state;
    expect(st.operational).toBe(data.solver.max_operational);
    expect(st.operational).toBeGreaterThanOrEqual(data.win.min_operational);
    expect(checkCrisisPlan(data, startCrisis(data), { calibrate: true, sentinels: 3, mitigation: "zne_readout|6000", distance: 5 })).not.toBeNull();
  });
});
