import { useMemo, useState, type DragEvent } from "react";
import { Icon } from "../art";
import { basisProbabilities, fidelity, parity, simulate, type Basis, type C, type Gate } from "../circuitSim";
import type { Json } from "../engine";
import { ScientificText } from "../math";
import { useSettings } from "../settings";
import { useGame } from "../store";
import { Details, Metric, Panel, ResultPanel } from "./common";

// Circuit Workshop (A5): drag gates from the palette onto two wires (or select a gate, then a slot) to prepare a target entangled state.
// Running the circuit uses the exact two-qubit statevector simulator (src/circuitSim.ts, conformance-tested against Qiskit).

type Cell = { gate: string; role?: "control" | "target" } | null;
const LABEL: Record<string, string> = { h: "H", x: "X", z: "Z", s: "S", cx: "CNOT" };
const HELP: Record<string, string> = { h: "superposition: |0⟩ → (|0⟩+|1⟩)/√2", x: "bit flip", z: "phase flip (sign of |1⟩)", s: "quarter phase (i on |1⟩)", cx: "control → target: flips the target when the control is 1" };

export function toGates(cells: Cell[][]): Gate[] {
  const out: Gate[] = [];
  for (const col of cells) {
    const ctl = col.findIndex((c) => c?.role === "control");
    if (ctl >= 0) { out.push(["cx", ctl, 1 - ctl]); continue; }
    col.forEach((c, q) => { if (c) out.push([c.gate as "h", q]); });
  }
  return out;
}

export function CircuitPuzzle() {
  const { mission, submitCircuit, last, state, solved, startSample } = useGame();
  const { sfx } = useSettings();
  const ui = mission!.ui as Json;
  const insts: Json[] = ui.instances;
  const [ix, setIx] = useState(() => Math.min(startSample ?? 0, insts.length - 1)); // a lesson link can open on a chosen target
  const inst = insts[ix];
  const limit: number = inst.max_gates ?? ui.max_gates; // the gate limit belongs to the target
  const [basis, setBasis] = useState<Basis>("zz"); // measurement layer: changes what is read out, never the prepared circuit
  const empty = () => Array.from({ length: ui.slots }, () => [null, null] as Cell[]);
  const [cells, setCells] = useState<Cell[][]>(empty);
  const [pick, setPick] = useState<string | null>(null);
  const gates = useMemo(() => toGates(cells), [cells]);
  const preview = useMemo(() => simulate(gates), [gates]);
  const target = inst.target as C[];
  const out: Json | null = last && last.instance === inst.id && last.fidelity !== undefined ? last : null;
  const canPlay = state === "strategy_configuration";
  const place = (col: number, q: number, gate: string) => {
    sfx("checkOn");
    setCells((cs) => cs.map((c, i) => (i !== col ? c : gate === "cx" ? (q === 0 ? [{ gate, role: "control" }, { gate, role: "target" }] : [{ gate, role: "target" }, { gate, role: "control" }]) as Cell[]
      : c.map((cell, w) => (w === q ? { gate } : cell?.gate === "cx" ? null : cell)))));
  };
  const clearCell = (col: number, q: number) => { sfx("undo"); setCells((cs) => cs.map((c, i) => (i !== col ? c : c[q]?.gate === "cx" ? [null, null] : c.map((cell, w) => (w === q ? null : cell))))); };
  const onCell = (col: number, q: number) => { if (!canPlay) return; if (pick) place(col, q, pick); else if (cells[col][q]) clearCell(col, q); };
  const onDrop = (e: DragEvent, col: number, q: number) => { e.preventDefault(); const g = e.dataTransfer.getData("text/gate"); if (g && canPlay) place(col, q, g); };
  const ket = (i: number) => (basis === "zz" ? `|${(i >> 1) & 1}${i & 1}⟩` : `|${(i >> 1) & 1 ? "−" : "+"}${i & 1 ? "−" : "+"}⟩`);
  const pTarget = basisProbabilities(target, basis), pNow = basisProbabilities(out ? simulate(out.gates) : preview, basis);
  const op = basis === "zz" ? "⟨ZZ⟩" : "⟨XX⟩";
  const fNow = fidelity(preview, target);
  const pickInstance = (i: number) => { setIx(i); setCells(empty()); setPick(null); };
  return (
    <div className="grid2">
      <div>
        <Panel title={`Circuit Workshop — target ${ix + 1} of ${insts.length}`} accent="purple">
          <p>Prepare <ScientificText text={inst.label} /> from |00⟩ using at most {limit} gates. Drag a gate onto a wire, or select a gate and then a slot. Click a placed gate to remove it.</p>
          <div className="palette" role="toolbar" aria-label="Gate palette">
            {(ui.palette as string[]).map((g) => (
              <button key={g} draggable onDragStart={(e) => e.dataTransfer.setData("text/gate", g)} aria-pressed={pick === g} className={`gate-chip ${pick === g ? "on" : ""}`}
                onClick={() => setPick((p) => (p === g ? null : g))} title={HELP[g]} aria-label={`gate ${LABEL[g]}: ${HELP[g]}`}>{LABEL[g]}</button>))}
          </div>
          <div className="circuit-grid" role="grid" aria-label="Circuit: two wires, time runs to the right">
            {[0, 1].map((q) => (
              <div key={q} className="wire" role="row">
                <span className="wire-label">q{q} |0⟩</span>
                {cells.map((col, c) => {
                  const cell = col[q];
                  return (
                    <button key={c} role="gridcell" className={`slot ${cell ? "filled" : ""} ${cell?.role ?? ""}`} onClick={() => onCell(c, q)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, c, q)}
                      aria-label={`slot ${c + 1} on q${q}${cell ? `: ${cell.gate === "cx" ? (cell.role === "control" ? "CNOT control" : "CNOT target") : LABEL[cell.gate]}` : ": empty"}`} disabled={!canPlay}>
                      {cell ? (cell.gate === "cx" ? (cell.role === "control" ? "●" : "⊕") : LABEL[cell.gate]) : ""}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="small muted">{gates.length} of {limit} gates · live preview: overlap with the target {(100 * fNow).toFixed(1)} %</p>
          <div className="row">
            <button onClick={() => { setCells(empty()); sfx("undo"); }} disabled={!canPlay || !gates.length}>Clear</button>
            <button className="primary" disabled={!canPlay || !gates.length} onClick={() => submitCircuit(inst.id, gates)}><Icon name="play" /> Run circuit</button>
          </div>
          <div className="row tight" role="group" aria-label="Targets">{insts.map((t, i) => <button key={t.id} aria-pressed={i === ix} className={`tab small ${i === ix ? "on" : ""}`} onClick={() => pickInstance(i)}>target {i + 1}{solved[t.id] ? " ✓" : ""}</button>)}</div>
        </Panel>
      </div>
      <div>
        <Panel title={`${out ? "Measurement probabilities of your circuit" : "Target state"} — ${basis === "zz" ? "Z" : "X"} basis`} accent="cyan">
          <fieldset className="choice-dim">
            <legend>Measure both qubits in</legend>
            <div className="row" role="radiogroup" aria-label="Measurement basis">
              <label className="radio"><input type="radio" name="basis" checked={basis === "zz"} onChange={() => setBasis("zz")} /> Z basis (reads ZZ)</label>
              <label className="radio"><input type="radio" name="basis" checked={basis === "xx"} onChange={() => setBasis("xx")} /> X basis (reads XX)</label>
            </div>
          </fieldset>
          <svg viewBox="0 0 360 170" width="100%" style={{ maxWidth: 480 }} role="img" aria-label={`Probabilities: ${pNow.map((p, i) => `${ket(i)} ${(100 * p).toFixed(0)}%`).join(", ")}; target ${pTarget.map((p, i) => `${ket(i)} ${(100 * p).toFixed(0)}%`).join(", ")}`}>
            {pNow.map((p, i) => (
              <g key={i}>
                <rect x={30 + i * 82} y={130 - 110 * pTarget[i]} width={56} height={110 * pTarget[i]} fill="none" stroke="#FFC857" strokeDasharray="4 3" />
                <rect className="bar-grow" x={38 + i * 82} y={130 - 110 * p} width={40} height={110 * p} fill="#FF2D95" />
                <text x={58 + i * 82} y={148} textAnchor="middle" fontSize={12} fill="#F1F5F9" fontFamily="JetBrains Mono, monospace">{ket(i)}</text>
                <text x={58 + i * 82} y={124 - 110 * p} textAnchor="middle" fontSize={11} fill="#F1F5F9">{(100 * p).toFixed(0)}%</text>
              </g>
            ))}
            <text x={4} y={166} fontSize={10} fill="#B4BBDD">pink: {out ? "your circuit" : "current wiring"} · dashed: target ({basis === "zz" ? "|q1 q0⟩" : "+/− outcomes of q1 q0"})</text>
          </svg>
          <div className="metrics">
            <Metric label={`${op} of ${out ? "your circuit" : "the current wiring"}`} value={(parity(pNow) >= 0 ? "+" : "−") + Math.abs(parity(pNow)).toFixed(2)} />
            <Metric label={`${op} of the target`} value={(parity(pTarget) >= 0 ? "+" : "−") + Math.abs(parity(pTarget)).toFixed(2)} />
            {out && <Metric label="fidelity with the target" value={`${(100 * out.fidelity).toFixed(2)} %`} tone={out.success ? "good" : "bad"} />}
            {out && <Metric label="gates used" value={`${out.gates_used} / ${limit}`} />}
          </div>
          <p className="small muted">{op} = P(both outcomes equal) − P(outcomes differ). |Φ⁺⟩ and |Φ⁻⟩ give the same histogram in the Z basis; in the X basis |Φ⁺⟩ gives equal outcomes and |Φ⁻⟩ opposite ones. The basis change (H on both qubits before readout) belongs to the measurement and costs no gates.</p>
          <p className="small muted">{ui.model} Probabilities are exact (not sampled); a measurement would show these frequencies on average.</p>
          <Details title="Advanced: amplitudes">
            <table className="tbl"><thead><tr><th>basis state</th><th>your amplitude</th><th>target amplitude</th></tr></thead>
              <tbody>{(out ? simulate(out.gates) : preview).map((a, i) => <tr key={i}><td>{ket(i)}</td><td className="mono">{a[0].toFixed(3)}{a[1] >= 0 ? "+" : "−"}{Math.abs(a[1]).toFixed(3)}i</td><td className="mono">{target[i][0].toFixed(3)}{target[i][1] >= 0 ? "+" : "−"}{Math.abs(target[i][1]).toFixed(3)}i</td></tr>)}</tbody></table>
            <p className="small muted"><ScientificText text={String.raw`Fidelity $|\langle \mathrm{target}|\psi\rangle|^2$ ignores a global phase: states that differ only by an overall sign are the same physical state.`} /></p>
          </Details>
        </Panel>
        {last && last.instance && last.fidelity !== undefined && <ResultPanel outcome={last} />}
      </div>
    </div>
  );
}
