import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { missionErrors, validateCampaign } from "../src/validate";

const raw = () => JSON.parse(readFileSync(resolve(process.cwd(), "public/data/campaign.json"), "utf8"));

describe("campaign data contract (schema generated from qta6.export.models)", () => {
  it("the shipped campaign passes and nothing is withheld", () => {
    const t0 = performance.now();
    const v = validateCampaign(raw());
    expect(v.fatal).toEqual([]);
    expect(v.withheld).toEqual([]);
    expect(v.data!.missions.length).toBe(raw().missions.length);
    expect(performance.now() - t0).toBeLessThan(3000);
  });

  it("a missing field, a misspelt ui field and a wrong type are caught per mission, with readable paths", () => {
    const d = raw();
    const c6 = d.missions.find((m: any) => m.id === "C6");
    delete c6.outcomes["5"].p_logical;                       // missing field the result screen reads
    const d1 = d.missions.find((m: any) => m.id === "D1");
    d1.ui.budgte = d1.ui.budget; delete d1.ui.budget;         // misspelt presentation field
    const a2 = d.missions.find((m: any) => m.id === "A2");
    a2.outcomes[Object.keys(a2.outcomes)[0]].success = "yes"; // wrong type
    const v = validateCampaign(d);
    const byId = Object.fromEntries(v.withheld.map((w) => [w.id, w.errors.join(" | ")]));
    expect(byId.C6).toMatch(/outcomes\.5\.p_logical: missing/);
    expect(byId.D1).toMatch(/ui\.budgte: unknown field/);
    expect(byId.D1).toMatch(/ui\.budget: missing/);
    expect(byId.A2).toMatch(/success: expected boolean/);
    // missions that depend on a withheld one are withheld too, instead of staying locked forever
    expect(Object.keys(byId)).toContain("A3");
    expect(v.data!.missions.find((m: any) => m.id === "A1")).toBeTruthy();
  });

  it("an unknown mission kind and a broken top level are rejected", () => {
    const d = raw();
    expect(missionErrors({ ...d.missions[0], kind: "teleport" })[0]).toMatch(/unknown kind/);
    expect(validateCampaign({ ...d, districts: "none" }).fatal[0]).toMatch(/districts/);
    expect(validateCampaign({}).fatal.length).toBe(1);
  });
});
