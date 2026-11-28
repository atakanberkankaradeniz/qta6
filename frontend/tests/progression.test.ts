import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { emptyProgress } from "../src/engine";
import { badges, levelFor, loadExtras, missionXp, parTime, performance, recordChallenge, starsFor, totalXp } from "../src/progression";

const data = JSON.parse(readFileSync(resolve(process.cwd(), "public/data/campaign.json"), "utf8"));
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("progression", () => {
  it("stars follow the grading: none for a missed goal, then efficiency among passing plans", () => {
    expect([starsFor(0), starsFor(59.9), starsFor(60), starsFor(91.9), starsFor(92), starsFor(99.4), starsFor(100), starsFor(undefined)]).toEqual([0, 0, 1, 1, 2, 2, 3, 0]);
  });
  it("XP grows with difficulty and stars; levels need 100 (n-1)^2 XP", () => {
    expect(missionXp("beginner", 3)).toBe(100);
    expect(missionXp("advanced", 1)).toBe(67);
    expect(levelFor(0)).toEqual({ level: 1, from: 0, to: 100 });
    expect(levelFor(450).level).toBe(3);
    const p = emptyProgress();
    p.completed.A1 = { best_score: 100, attempts: 1 };
    p.completed.C6 = { best_score: 60, attempts: 2 };
    expect(totalXp(p, data, { crisisBest: 10, challenge: {} })).toBe(100 + 67 + 250);
  });
  it("badges are earned from real completions and never from nothing", () => {
    const none = badges(emptyProgress(), data, { crisisBest: 0, challenge: {} });
    expect(none.length).toBe(14);
    expect(none.some((b) => b.earned)).toBe(false);
    const p = emptyProgress();
    for (const m of data.missions) if (m.district === "neon_labs") p.completed[m.id] = { best_score: 100, attempts: 1 };
    const got = badges(p, data, { crisisBest: 0, challenge: { D1: parTime("beginner") } }).filter((b) => b.earned).map((b) => b.id);
    expect(got).toEqual(expect.arrayContaining(["sentinel", "against_clock"]));
    expect(got).not.toContain("code_keeper");
  });
  it("performance separates accuracy, efficiency and problem solving", () => {
    const pass = performance({ success: true, score: 96, efficiency: 0.9, goals: { met: 2, total: 2 } }, 1, 0);
    expect(pass).toEqual({ accuracy: 1, efficiency: 0.9, problemSolving: 1, stars: 2 });
    const miss = performance({ success: false, score: 0, efficiency: null, goals: { met: 1, total: 2 } }, 3, 2);
    expect(miss.accuracy).toBe(0.5);
    expect(miss.efficiency).toBe(0);
    expect(miss.problemSolving).toBeCloseTo(1 / 2);
    expect(miss.stars).toBe(0);
  });
  it("challenge times keep the personal best and are validated on load", () => {
    const s = mem();
    expect(recordChallenge("A1", 80, s)).toBe(true);
    expect(recordChallenge("A1", 95, s)).toBe(false);
    expect(recordChallenge("A1", 60, s)).toBe(true);
    s.setItem("qta6.challenge", JSON.stringify({ ...JSON.parse(s.getItem("qta6.challenge")!), "../x": 5, B1: -3 }));
    expect(loadExtras(s).challenge).toEqual({ A1: 60 });
  });
});
