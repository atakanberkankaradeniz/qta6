// Progression layer: stars, Quantum XP, player level, badges, the end-of-mission performance summary and the optional challenge timer.
// Everything is derived from the graded results the engine produced (qta6.game.grading: 0 for a missed goal, 60-100 for a passing plan
// by its efficiency); nothing here changes a scientific result or a success condition.
import { safeStorage, type Json, type Progress } from "./engine";

/** 1 star: the mission is passed. 2: efficiency >= 80 % of the best passing plan (score >= 92). 3: the best passing plan (score >= 99.5). */
export function starsFor(score: number | null | undefined): 0 | 1 | 2 | 3 {
  if (typeof score !== "number" || score < 60) return 0;
  return score >= 99.5 ? 3 : score >= 92 ? 2 : 1;
}

const BASE_XP: Record<string, number> = { beginner: 100, intermediate: 150, advanced: 200 };
/** XP of one completed mission: its difficulty, scaled by its stars (a third per star). */
export const missionXp = (difficulty: string, stars: number) => Math.round(((BASE_XP[difficulty] ?? 100) * stars) / 3);

export interface Extras { crisisBest: number; challenge: Record<string, number> }
const CRISIS_KEY = "qta6.crisis.best", CHALLENGE_KEY = "qta6.challenge";

export function loadExtras(storage: Pick<Storage, "getItem"> | null = safeStorage()): Extras {
  try {
    const c = Number(storage?.getItem(CRISIS_KEY) ?? 0);
    const raw = JSON.parse(storage?.getItem(CHALLENGE_KEY) ?? "{}");
    const challenge: Record<string, number> = {};
    if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw)) if (/^[A-Z][0-9]{1,2}$/.test(k) && typeof v === "number" && v > 0) challenge[k] = v;
    return { crisisBest: Number.isFinite(c) && c > 0 ? c : 0, challenge };
  } catch { return { crisisBest: 0, challenge: {} }; }
}

/** Store a challenge time if it is the best one for the mission (seconds). */
export function recordChallenge(missionId: string, seconds: number, storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage()): boolean {
  try {
    const cur = loadExtras(storage).challenge;
    if (cur[missionId] !== undefined && cur[missionId] <= seconds) return false;
    storage?.setItem(CHALLENGE_KEY, JSON.stringify({ ...cur, [missionId]: Math.round(seconds) }));
    return true;
  } catch { return false; }
}

/** Par time of the optional challenge mode, by difficulty (seconds). */
export const parTime = (difficulty: string) => ({ beginner: 90, intermediate: 150, advanced: 240 } as Record<string, number>)[difficulty] ?? 150;

export function totalXp(progress: Progress, data: Json | null, extras: Extras): number {
  if (!data) return 0;
  let xp = 0;
  for (const m of data.missions as Json[]) {
    const rec = progress.completed[m.id];
    if (rec) xp += missionXp(m.difficulty, Math.max(1, starsFor(rec.best_score)));
  }
  xp += 25 * extras.crisisBest;
  xp += 20 * Object.keys(extras.challenge).filter((id) => { const m = (data.missions as Json[]).find((x) => x.id === id); return m && extras.challenge[id] <= parTime(m.difficulty); }).length;
  return xp;
}

/** Level n needs 100 (n - 1)^2 XP: 1 at 0, 2 at 100, 3 at 400, 4 at 900 ... */
export function levelFor(xp: number): { level: number; from: number; to: number } {
  const level = 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 100));
  return { level, from: 100 * (level - 1) ** 2, to: 100 * level ** 2 };
}

export interface Badge { id: string; name: string; description: string; earned: boolean }
const done = (p: Progress, ids: string[]) => ids.every((id) => id in p.completed);
const district = (data: Json, id: string) => (data.missions as Json[]).filter((m) => m.district === id).map((m) => m.id as string);

export function badges(progress: Progress, data: Json | null, extras: Extras): Badge[] {
  if (!data) return [];
  const stars = (id: string) => starsFor(progress.completed[id]?.best_score);
  const ids = (data.missions as Json[]).map((m) => m.id as string);
  const has = (id: string) => ids.includes(id);
  const defs: [string, string, string, boolean][] = [
    ["first_light", "First Light", "Measure your first qubit (A1).", done(progress, ["A1"])],
    ["phase_hunter", "Phase Hunter", "Find the error that hides in the wrong basis (A2).", done(progress, ["A2"])],
    ["entangler", "Entangler", "Prepare every Bell state with the fewest gates (A5, three stars).", has("A5") && stars("A5") === 3],
    ["echo_master", "Echo Master", "Hold a qubit with refocusing pulses (A6).", done(progress, ["A6"].filter(has))],
    ["sentinel", "Sentinel Engineer", "Complete every Neon Labs detection mission.", done(progress, district(data, "neon_labs"))],
    ["calibrator", "Calibration Expert", "Complete every Sunset Bay mitigation mission.", done(progress, district(data, "sunset_bay"))],
    ["code_keeper", "Code Keeper", "Complete every Quantum Core correction mission.", done(progress, district(data, "quantum_core"))],
    ["harbor_master", "Harbor Master", "Complete every Circuit Harbor optimization mission.", done(progress, district(data, "circuit_harbor"))],
    ["trap_spotter", "Trap Spotter", "See through a silent syndrome and an ambiguous one (C5 and C10).", done(progress, ["C5", "C10"].filter(has))],
    ["meltdown", "Meltdown Averted", "Restore the central processor (N1).", done(progress, ["N1"])],
    ["perfectionist", "Perfectionist", "Earn three stars on ten missions.", ids.filter((id) => stars(id) === 3).length >= 10],
    ["efficient", "Efficient Engineer", "Earn at least two stars on twenty missions.", ids.filter((id) => stars(id) >= 2).length >= 20],
    ["crisis_manager", "Crisis Manager", "Keep the city running in crisis mode (10 of 12 district-rounds).", extras.crisisBest >= 10],
    ["against_clock", "Against the Clock", "Beat the par time of a mission in challenge mode.", Object.entries(extras.challenge).some(([id, s]) => { const m = (data.missions as Json[]).find((x) => x.id === id); return !!m && s <= parTime(m.difficulty); })],
  ];
  return defs.map(([id, name, description, earned]) => ({ id, name, description, earned }));
}

export interface Performance { accuracy: number; efficiency: number; problemSolving: number; stars: 0 | 1 | 2 | 3 }
/** Three separate readings of one attempt: scientific accuracy (goals met), resource efficiency (among passing plans; 0 if a goal was
 *  missed) and problem solving (fewer runs and hints for the same result). */
export function performance(last: Json, runs: number, hints: number): Performance {
  const g = last?.goals as { met: number; total: number } | undefined;
  const accuracy = g ? g.met / Math.max(1, g.total) : last?.success ? 1 : 0;
  const efficiency = last?.success ? (typeof last.efficiency === "number" ? last.efficiency : 1) : 0;
  const problemSolving = Math.max(0, Math.min(1, 1 / (1 + 0.25 * Math.max(0, runs - 1) + 0.25 * hints)));
  return { accuracy, efficiency, problemSolving, stars: starsFor(last?.score) };
}
