// Runtime validation of the campaign data against the JSON Schema generated from the Python models (qta6.export.models via
// scripts/generate_ts_types.py). Supports exactly the subset pydantic emits: $ref/$defs, type, properties, required, additionalProperties,
// items, enum, const, anyOf, oneOf (with an optional discriminator mapping) and pattern. Each mission is validated on its own: a broken
// mission is withheld with a readable reason instead of breaking a screen; a broken top level stops the load with a clear message.
import schema from "./generated/campaign.schema.json";
import type { Campaign } from "./generated/campaign";

type S = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ROOT = schema as S;

function resolve(s: S): S {
  let cur = s;
  while (cur && cur.$ref) cur = ROOT.$defs[cur.$ref.split("/").pop() as string];
  return cur;
}

const typeOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

/** Errors as "path: message" (empty = valid). Stops at `limit` errors. */
export function check(v: unknown, sIn: S, path = "$", out: string[] = [], limit = 20): string[] {
  if (out.length >= limit) return out;
  const s = resolve(sIn);
  if (!s || Object.keys(s).length === 0) return out; // {} = any
  if ("const" in s && v !== s.const) { out.push(`${path}: expected ${JSON.stringify(s.const)}`); return out; }
  if (s.enum && !s.enum.includes(v)) { out.push(`${path}: expected one of ${s.enum.join(", ")}`); return out; }
  if (s.discriminator && s.oneOf) {
    const tag = (v as S)?.[s.discriminator.propertyName];
    const ref = s.discriminator.mapping?.[tag];
    if (!ref) { out.push(`${path}: unknown ${s.discriminator.propertyName} ${JSON.stringify(tag)}`); return out; }
    return check(v, { $ref: ref }, path, out, limit);
  }
  for (const key of ["anyOf", "oneOf"] as const) {
    if (s[key]) {
      const results = (s[key] as S[]).map((x) => check(v, x, path, [], limit));
      const ok = results.filter((r) => r.length === 0).length;
      if (key === "anyOf" ? ok === 0 : ok !== 1) {
        if (ok > 1) out.push(`${path}: matches more than one alternative`);
        else out.push(...results.reduce((a, b) => (b.length < a.length ? b : a)).slice(0, limit - out.length));
      }
      return out;
    }
  }
  const t = s.type;
  if (t) {
    const actual = typeOf(v);
    const okType = (Array.isArray(t) ? t : [t]).some((x: string) => x === actual || (x === "integer" && actual === "number" && Number.isInteger(v)) || (x === "number" && actual === "number"));
    if (!okType) { out.push(`${path}: expected ${Array.isArray(t) ? t.join("|") : t}, got ${actual}`); return out; }
  }
  if (typeof v === "string" && s.pattern && !new RegExp(s.pattern).test(v)) out.push(`${path}: does not match ${s.pattern}`);
  if (Array.isArray(v) && s.items) v.forEach((x, i) => check(x, s.items, `${path}[${i}]`, out, limit));
  if (v && typeof v === "object" && !Array.isArray(v) && (s.properties || s.additionalProperties !== undefined)) {
    const o = v as S, props: S = s.properties ?? {};
    for (const r of s.required ?? []) if (!(r in o)) out.push(`${path}.${r}: missing`);
    for (const [k, x] of Object.entries(o)) {
      if (out.length >= limit) break;
      if (k in props) check(x, props[k], `${path}.${k}`, out, limit);
      else if (s.additionalProperties === false) out.push(`${path}.${k}: unknown field`);
      else if (s.additionalProperties && typeof s.additionalProperties === "object") check(x, s.additionalProperties, `${path}.${k}`, out, limit);
    }
  }
  return out;
}

/** Schema errors of one mission (empty = valid). */
export const missionErrors = (m: unknown): string[] => check(m, ROOT.properties.missions.items, "mission");

export interface Validated { data: Campaign | null; withheld: { id: string; title: string; errors: string[] }[]; fatal: string[] }

/** Validate the top level and each mission. Invalid missions are removed (and listed); the rest of the campaign stays playable. */
export function validateCampaign(raw: unknown): Validated {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as S).missions)) return { data: null, withheld: [], fatal: ["$: not a campaign file (missing missions)"] };
  const { missions, ...top } = raw as S;
  const topSchema: S = { ...ROOT, properties: { ...ROOT.properties, missions: { type: "array" } } };
  const fatal = check({ ...top, missions: [] }, topSchema);
  if (fatal.length) return { data: null, withheld: [], fatal };
  const item = ROOT.properties.missions.items;
  const ok: S[] = [], withheld: Validated["withheld"] = [];
  missions.forEach((m: S, i: number) => {
    const errors = check(m, item, `missions[${i}] (${m?.id ?? "?"})`);
    if (errors.length) withheld.push({ id: String(m?.id ?? i), title: String(m?.title ?? ""), errors }); else ok.push(m);
  });
  const ids = new Set(ok.map((m) => m.id));
  // a mission whose prerequisite was withheld could never unlock: withhold it too, with the reason
  for (let changed = true; changed;) {
    changed = false;
    for (const m of [...ok]) {
      const miss = (m.unlock_requires as string[]).filter((r) => !ids.has(r));
      if (miss.length) { ok.splice(ok.indexOf(m), 1); ids.delete(m.id); withheld.push({ id: m.id, title: m.title, errors: [`requires withheld mission ${miss.join(", ")}`] }); changed = true; }
    }
  }
  return { data: { ...(raw as S), missions: ok } as Campaign, withheld, fatal: [] };
}
