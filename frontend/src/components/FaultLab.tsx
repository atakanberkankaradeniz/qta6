import { useMemo, useState } from "react";
import type { Json } from "../engine";
import { anticommute, traceFault, type PauliChar } from "../faultLab";
import { CircuitView, schedule, type Mark } from "./CircuitView";

const GATE_NAME: Record<string, string> = { h: "H", s: "S", sdg: "S†", sx: "√X", sxdg: "√X†", cz: "CZ", cx: "CNOT", rz: "T", swap: "SWAP" };

/** Place one X, Y or Z error at a point of the protected circuit and follow it gate by gate: how H, S and CZ transform and spread it, which
 *  sentinel sees it (and why: anticommutation with what that sentinel watches there), whether the shot is discarded, and whether a kept shot is damaged.
 *  Pure Clifford Pauli tracking, conformance-tested against the Python engine; it costs nothing and does not change the mission. */
export function FaultLab({ outcome, nData }: { outcome: Json; nData: number }) {
  const gates = outcome.gates as (string | number)[][];
  const ancillas: number[] = outcome.ancillas ?? [];
  const nq = nData + ancillas.length;
  const [q, setQ] = useState(0);
  const [after, setAfter] = useState(-1);
  const [p, setP] = useState<PauliChar>("X");
  const [step, setStep] = useState(0);
  const t = useMemo(() => traceFault(gates, nq, ancillas, outcome.stabilizers ?? null, q, after, p), [gates, nq, ancillas, outcome.stabilizers, q, after, p]);
  const { colOf, cols } = useMemo(() => schedule(gates, nq), [gates, nq]);
  const positions = useMemo(() => [-1, ...gates.map((g, i) => ((g.slice(1) as number[]).includes(q) ? i : -2)).filter((i) => i >= 0)], [gates, q]);
  const nSteps = t.steps.length + 1; // the last frame is the readout
  const s = Math.min(step, nSteps);
  const reset = (fn: () => void) => { fn(); setStep(0); };
  const injCol = after < 0 ? -0.6 : colOf[after] + 0.5;
  const frame = s === 0 ? { col: injCol, label: [...Array(nq)].map((_, i) => (i === q ? p : "I")).join("") }
    : s <= t.steps.length ? { col: colOf[t.steps[s - 1].gate] + 0.5, label: t.steps[s - 1].after }
      : { col: cols - 0.4, label: t.final };
  const marks: Mark[] = [{ q, col: injCol, label: p, tone: "inject" }];
  if (s > 0) for (let i = 0; i < nq; i++) if (frame.label[i] !== "I") marks.push({ q: i, col: frame.col, label: frame.label[i], tone: "pauli" });
  if (s === nSteps) t.syndrome.forEach((b, k) => { if (b) marks.push({ q: ancillas[k], col: cols - 0.4, label: "!", tone: "alarm" }); });
  const fired = ancillas.filter((_, k) => t.syndrome[k]).map((a) => `a${a - nData}`);
  const verdict = t.outcome === "detected" ? `Shot discarded: ${fired.join(" and ")} fired, so post-selection throws this shot away.`
    : t.outcome === "undetected_damaging" ? "Shot kept but damaged: no sentinel sees this error, and it changes the ideal state."
      : t.outcome === "undetected_harmless" ? "Shot kept and unharmed: no sentinel fires, and what is left commutes with every stabilizer of the ideal state (it acts like a stabilizer)."
        : t.stoppedAt !== null ? `A T gate (gate ${t.stoppedAt + 1}) turns this ${t.steps.length ? "error" : p} into a superposition of Paulis: exact Clifford tracking stops here. This is why a T gate on a watched wire breaks a sentinel.`
          : "Shot kept. Whether the state is damaged cannot be decided by Pauli tracking, because this circuit contains T gates.";
  const where = (g: number) => (g < 0 ? `at the input of q${q}` : `after gate ${g + 1} (${GATE_NAME[gates[g][0] as string] ?? gates[g][0]} on ${(gates[g].slice(1) as number[]).map((x) => (x >= nData ? `a${x - nData}` : `q${x}`)).join(", ")})`);
  return (
    <div className="fault-lab">
      <p className="muted small">Place one error, then step through the circuit. Exact Pauli tracking of this Clifford circuit (the same rules as the Python engine, checked against it); it costs nothing and does not run the mission.</p>
      <div className="form">
        <label>error<select value={p} onChange={(e) => reset(() => setP(e.target.value as PauliChar))}>{(["X", "Z", "Y"] as const).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>on wire<select value={q} onChange={(e) => reset(() => { setQ(+e.target.value); setAfter(-1); })}>
          {[...Array(nq)].map((_, i) => <option key={i} value={i}>{i < nData ? `q${i} (data)` : `a${i - nData} (sentinel)`}</option>)}</select></label>
        <label>where<select value={after} onChange={(e) => reset(() => setAfter(+e.target.value))}>{positions.map((g) => <option key={g} value={g}>{where(g)}</option>)}</select></label>
      </div>
      <CircuitView gates={gates} nData={nData} nAncilla={ancillas.length} marks={marks} />
      <div className="row" role="group" aria-label="Step through the propagation">
        <button className="small" onClick={() => setStep(Math.max(0, s - 1))} disabled={s === 0}>◀ Back</button>
        <span className="mono small" aria-live="polite">step {s} / {nSteps}</span>
        <button className="small" onClick={() => setStep(Math.min(nSteps, s + 1))} disabled={s === nSteps}>Next ▶</button>
        <button className="small" onClick={() => setStep(nSteps)} disabled={s === nSteps}>Jump to readout</button>
      </div>
      <ol className="trace-steps">
        <li className={s === 0 ? "on" : ""}>{p} placed on {q < nData ? `q${q}` : `a${q - nData}`} {where(after).replace(/^at the input of q\d+/, "at the start")}.</li>
        {t.steps.map((st, i) => <li key={st.gate} className={s === i + 1 ? "on" : ""}>{st.note}</li>)}
        {t.stoppedAt === null && <li className={s === nSteps ? "on" : ""}>Readout: each sentinel is measured in the Z basis; an X or Y left on it flips the result. Final error: <span className="mono">{t.final.split("").map((c, i) => (c === "I" ? "" : `${c}${i < nData ? `q${i}` : `a${i - nData}`}`)).filter(Boolean).join(" ") || "none"}</span>.</li>}
      </ol>
      <p className={`fault-verdict ${t.outcome}`} role="status"><strong>{verdict}</strong></p>
      {ancillas.length > 0 && t.stoppedAt === null && (
        <>
          <h4>Why each sentinel does or does not fire</h4>
          <ul className="small">
            {t.why.map((w) => (
              <li key={w.ancilla}>
                <strong>a{w.ancilla - nData}</strong> {w.watches === "I" ? `does not watch ${q < nData ? `q${q}` : "this wire"} at this point, so it cannot see the error.`
                  : `watches this point as ${w.watches}. ${p} ${anticommute(p, w.watches) ? "anticommutes" : "commutes"} with ${w.watches}, so its readout ${anticommute(p, w.watches) ? "flips: alarm" : "stays 0: silent"}.`}
              </li>
            ))}
          </ul>
          <p className="muted small">"Watches as" is the sentinel's Z readout propagated backwards to the point of the error: the check operator there. A single-qubit error flips the sentinel exactly when it anticommutes with that operator.</p>
        </>
      )}
      {t.outcome === "undetected_damaging" && <p className="muted small">Anticommutes with the stabilizer{t.anticommutesWith.length > 1 ? "s" : ""} <span className="mono">{t.anticommutesWith.join(", ")}</span> of the ideal state (character i = qubit i), so the kept state is no longer the ideal one.</p>}
    </div>
  );
}
