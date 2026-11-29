// Shareable lesson links: ?lesson=C5&variant=2&sample=1 opens one mission, one verified variant (0 = the original) and one starting
// sample (1-based: which syndrome / target / incident the workspace opens on) in a temporary lesson session. Lesson progress lives in
// sessionStorage and never touches the campaign save.
import type { Json } from "./engine";

export interface Lesson { mission: string; variant: number; sample: number }
export const LESSON_KEY = "qta6.lesson.save";

export function parseLesson(search: string): Lesson | null {
  const q = new URLSearchParams(search);
  const mission = q.get("lesson");
  if (!mission || !/^[A-Z]\d{1,2}$/.test(mission)) return null;
  const int = (k: string, min: number) => { const v = Number(q.get(k) ?? min); return Number.isInteger(v) && v >= min && v < 100 ? v : min; };
  return { mission, variant: int("variant", 0), sample: int("sample", 1) };
}

export function lessonUrl(base: string, l: Lesson): string {
  const u = new URL(base);
  u.search = ""; u.hash = "";
  u.searchParams.set("lesson", l.mission);
  if (l.variant > 0) u.searchParams.set("variant", String(l.variant));
  if (l.sample > 1) u.searchParams.set("sample", String(l.sample));
  return u.toString();
}

export const lessonFromLocation = (): Lesson | null => (typeof window === "undefined" ? null : parseLesson(window.location.search));

/** How many starting samples a mission (as played, i.e. with its variant applied) offers. */
export function sampleCount(m: Json | null | undefined): number {
  if (!m?.ui) return 1;
  if (m.kind === "integrated") return m.ui.blind?.cases?.length ?? 1;
  return Array.isArray(m.ui.instances) && ["decoding", "circuit"].includes(m.kind) ? m.ui.instances.length : 1;
}

/** Human label of a sample, for the link builder. */
export function sampleLabel(m: Json, i: number): string {
  if (m.kind === "integrated") return m.ui.blind?.cases?.[i]?.title ?? `incident ${i + 1}`;
  if (m.kind === "circuit") return `target ${i + 1}`;
  return `syndrome ${i + 1}`;
}
