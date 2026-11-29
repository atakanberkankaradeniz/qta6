// N1 Blind Diagnosis rules (mirrors qta6.scenarios.blind_diagnosis): at most `max` measurements, a reading is shown only once it is made,
// and the incident model is "exactly one subsystem is out of spec".
import type { Json } from "./engine";

export interface BlindState { measured: string[]; diagnosis: string | null; first: string | null; decided: boolean }
export const emptyBlind = (): BlindState => ({ measured: [], diagnosis: null, first: null, decided: false });

export function measure(s: BlindState, id: string, max: number): BlindState | string {
  if (s.decided) return "The diagnosis is already decided.";
  if (s.measured.includes(id)) return "Already measured.";
  if (s.measured.length >= max) return `Only ${max} measurements are available.`;
  return { ...s, measured: [...s.measured, id] };
}

export function decide(s: BlindState, diagnosis: string, first: string): BlindState | string {
  if (s.decided) return "The diagnosis is already decided.";
  if (!s.measured.length) return "Make at least one measurement first.";
  return { ...s, diagnosis, first, decided: true };
}

/** Faults compatible with the readings taken so far. */
export function consistent(blind: Json, c: Json, measured: string[]): string[] {
  const sub: Record<string, string> = Object.fromEntries((blind.measurements as Json[]).map((m) => [m.id, m.subsystem]));
  return Object.keys(blind.diagnoses).filter((h) => measured.every((id) => (c.results[id].status === "out_of_spec") === (sub[id] === h)));
}

export interface Verdict { correct: boolean; firstCorrect: boolean; truth: string; firstTruth: string; separating: { id: string; title: string; display: string; made: boolean; against: string }[] }

/** The verdict after the decision: the measurements whose reading is compatible with exactly one of (your diagnosis, an alternative). */
export function verdict(blind: Json, c: Json, ref: Json, s: BlindState): Verdict {
  const truth: string = ref.dominant, firstTruth: string = ref.first_intervention;
  const others = s.diagnosis === truth ? Object.keys(blind.diagnoses).filter((h) => h !== truth) : [truth];
  const separating = others.flatMap((h) => (blind.measurements as Json[])
    .filter((m) => consistent(blind, c, [m.id]).includes(s.diagnosis!) !== consistent(blind, c, [m.id]).includes(h))
    .map((m) => ({ id: m.id, title: m.title, display: c.results[m.id].display, made: s.measured.includes(m.id), against: h })));
  return { correct: s.diagnosis === truth, firstCorrect: s.first === firstTruth, truth, firstTruth, separating };
}
