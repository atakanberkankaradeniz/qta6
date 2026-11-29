import { useState } from "react";
import { Icon } from "../art";
import { decide, measure, verdict, type BlindState } from "../blindDiagnosis";
import type { Json } from "../engine";
import { useSettings } from "../settings";
import { ProvenanceBadge } from "./common";

const SUBSYSTEM: Record<string, string> = { core: "Core circuit (detection)", sensor: "Sensor lab (mitigation)", memory: "Logical memory (correction)" };

/** N1 Blind Diagnosis: symptoms first, at most two measurements (each reading appears only when it is made), then a decision and its verdict. */
export function BlindDiagnosis({ blind, c, refCase, s, setS }: { blind: Json; c: Json; refCase: Json; s: BlindState; setS: (s: BlindState) => void }) {
  const { sfx } = useSettings();
  const [dx, setDx] = useState<string | null>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const max: number = blind.max_measurements;
  const left = max - s.measured.length;
  const apply = (r: BlindState | string, ok: string) => { if (typeof r === "string") { setMsg(r); sfx("invalid"); } else { setMsg(null); setS(r); sfx(ok as never); } };
  const v = s.decided ? verdict(blind, c, refCase, s) : null;
  return (
    <div className="blind">
      <h4>{c.title}</h4>
      <ul className="plain-list">{(c.symptoms as string[]).map((t) => <li key={t}><Icon name="warn" /> {t}</li>)}</ul>
      <p className="small muted">{blind.model}</p>
      <h4>Measurements <span className="chip" aria-live="polite">{left} of {max} left</span></h4>
      <div className="grid3">
        {(blind.measurements as Json[]).map((m) => {
          const done = s.measured.includes(m.id), r = c.results[m.id];
          return (
            <div key={m.id} className="card" data-measurement={m.id}>
              <strong>{m.title}</strong>
              <p className="small">{m.what}</p>
              <p className="small muted">{m.spec}</p>
              {done ? (
                <p className={r.status === "out_of_spec" ? "bad" : "ok"}><Icon name={r.status === "out_of_spec" ? "cross" : "check"} /> {r.display} — {r.status === "out_of_spec" ? "out of spec" : "in spec"}</p>
              ) : (
                <button onClick={() => apply(measure(s, m.id, max), "checkOn")} disabled={s.decided || left <= 0}><Icon name="flask" /> Measure</button>
              )}
            </div>
          );
        })}
      </div>
      {left <= 0 && !s.decided && <p className="small">No measurements left: decide with the readings you have.</p>}
      {!s.decided && (
        <>
          <fieldset className="choice-dim"><legend>Dominant fault</legend>
            <div role="radiogroup" aria-label="Dominant fault" className="stack">{Object.entries<string>(blind.diagnoses).map(([k, t]) => (
              <label key={k} className="radio"><input type="radio" name="blind-dx" checked={dx === k} onChange={() => setDx(k)} /> {t}</label>))}</div></fieldset>
          <fieldset className="choice-dim"><legend>Intervene first on</legend>
            <div role="radiogroup" aria-label="Intervene first on" className="row">{Object.keys(blind.diagnoses).map((k) => (
              <label key={k} className="radio"><input type="radio" name="blind-first" checked={first === k} onChange={() => setFirst(k)} /> {SUBSYSTEM[k] ?? k}</label>))}</div></fieldset>
          <button className="primary" disabled={!dx || !first || !s.measured.length} onClick={() => apply(decide(s, dx!, first!), "confirm")}>Decide</button>
        </>
      )}
      {msg && <p className="bad" role="alert">{msg}</p>}
      {v && (
        <div className="card" role="status">
          <p><Icon name={v.correct ? "check" : "cross"} /> Your diagnosis: <strong>{blind.diagnoses[s.diagnosis!]}</strong> · true fault: <strong>{blind.diagnoses[v.truth]}</strong></p>
          <p><Icon name={v.firstCorrect ? "check" : "cross"} /> First intervention: {SUBSYSTEM[s.first!]} (right choice: {SUBSYSTEM[v.firstTruth]})</p>
          <p className="small"><strong>{v.correct ? "How the readings rule out the alternatives:" : "The measurement that tells your diagnosis and the true fault apart:"}</strong></p>
          <ul className="small">{[...new Set(v.separating.map((x) => x.id))].map((id) => {
            const xs = v.separating.filter((x) => x.id === id), x = xs[0];
            return <li key={id}>{x.title}: {x.display}{v.correct ? ` (rules out: ${xs.map((y) => blind.diagnoses[y.against].toLowerCase()).join("; ")})` : ""} — {x.made ? "you made this measurement" : "you did not make this measurement"}</li>;
          })}</ul>
          <ProvenanceBadge kind="monte_carlo" />
          <p className="small muted">Continue to plan the protection. The plan stage uses the processor's standard calibration: the incident has been isolated.</p>
        </div>
      )}
    </div>
  );
}
