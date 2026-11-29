import { useState } from "react";
import type { Json } from "../engine";
import { Icon } from "../art";
import { ScientificText } from "../math";
import { useGame } from "../store";
import { LineChart } from "./charts";
import { Details, Metric, Panel, ResultPanel } from "./common";
import { layoutInstance } from "./DecoderWorkspace";

// Generic workspace for the missions built on the scientific extensions (M7 twirling, M8 PEC, C9 decoder duel, C10 ambiguous syndrome,
// C11 correlated matching, C12 correlated pair errors): one radio group per dimension, every combination precomputed by the engine, the model's limits stated up front.

export function fmtMetric(v: unknown, fmt?: string): string {
  if (Array.isArray(v)) return `[${v.map((x) => fmtMetric(x, fmt === "interval" ? "pct3" : fmt)).join(", ")}]`;
  if (typeof v !== "number" || !Number.isFinite(v)) return "n/a";
  switch (fmt) {
    case "pct": return `${(100 * v).toFixed(2)} %`;
    case "pct3": return `${(100 * v).toFixed(3)} %`;
    case "x4": return v.toFixed(4);
    case "sci": return v.toExponential(2);
    case "signed": return `${v >= 0 ? "+" : ""}${v.toFixed(4)}`;
    case "x": return `${v.toFixed(2)}×`;
    case "int": return Math.round(v).toLocaleString("en");
    case "us": return `${v.toFixed(1)} µs`;
    default: return v.toPrecision(4);
  }
}

function LatticeChoice({ lattice, pick }: { lattice: Json; pick: string | null }) {
  const inst = { ...lattice.instance, data_coords: lattice.data_coords };
  const lay = layoutInstance(inst, { d: inst.distance, geometry: lattice.geometry });
  const a = new Set<number>(lattice.corrections.single_error), b = new Set<number>(lattice.corrections.likely_class);
  const ev = new Set<number>(inst.events);
  return (
    <figure className="choice-lattice">
      <svg viewBox={`0 0 ${lay.W} ${lay.H}`} role="img" aria-label={`Distance ${inst.distance} lattice with ${inst.events.length} alarms. Correction A (lightest error) flips data qubits ${[...a].join(", ")}; correction B flips ${[...b].join(", ")}.`}>
        {lay.plaquettes.map((p, i) => <polygon key={i} points={p.pts} fill={p.type === "Z" ? "#0c3340" : "#241a55"} stroke={p.type === "Z" ? "#00E5FF" : "#8B5CF6"} strokeWidth={1} />)}
        {Object.entries(lay.node).map(([k, p]) => ev.has(Number(k)) ? <circle key={k} cx={p.x} cy={p.y} r={12} fill="#FF2D95" /> : null)}
        {(inst.edges as Json[]).map((e) => {
          const g = lay.edge[e.id], inA = a.has(e.id), inB = b.has(e.id);
          return (
            <g key={e.id}>
              <circle cx={g.x} cy={g.y} r={5} fill="#3A4488" />
              {inA && <circle cx={g.x} cy={g.y} r={13} fill="none" stroke="#FFC857" strokeWidth={pick === "single_error" ? 4 : 2} strokeDasharray="4 3" />}
              {inB && <circle cx={g.x} cy={g.y} r={18} fill="none" stroke="#00E5FF" strokeWidth={pick === "likely_class" ? 4 : 2} />}
            </g>
          );
        })}
      </svg>
      <figcaption className="small">● pink: alarms · dashed yellow: correction A (the lightest error, {a.size} flips) · cyan: correction B ({b.size} flips). Both silence every alarm.</figcaption>
    </figure>
  );
}

function DataTable({ t, label }: { t: Json; label: string }) {
  return (
    <div className="tbl-wrap" tabIndex={0} role="region" aria-label={`${label} (scrollable)`}><table className="tbl" aria-label={label}>
      <thead><tr>{t.columns.map((c: string) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{t.rows.map((r: Json[], i: number) => <tr key={i}>{r.map((v, j) => <td key={j} className={t.fmt[j] ? "mono" : undefined}>{t.fmt[j] ? fmtMetric(v, t.fmt[j]) : String(v)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

/** Syndrome records of several devices: one row per check, one column per round (filled = the check fired), then the statistics. */
function Evidence({ ev }: { ev: Json }) {
  const checks: string[] = ev.checks;
  return (
    <Panel title={ev.title} accent="cyan">
      {Object.entries<string[]>(ev.records).map(([dev, rows]) => (
        <figure key={dev} className="records">
          <figcaption className="small"><strong>Device {dev}</strong>: first {rows.length} rounds (filled = the check fired)</figcaption>
          <svg viewBox={`0 0 ${40 + rows.length * 14} ${checks.length * 16 + 4}`} width="100%" style={{ maxWidth: 420 }} role="img"
            aria-label={`Device ${dev}: ${checks.map((c, i) => `${c} fired in ${rows.filter((r) => r[i] === "1").length} of ${rows.length} rounds`).join("; ")}`}>
            {checks.map((c, i) => (
              <g key={c}>
                <text x={0} y={i * 16 + 13} fontSize={11} fill="#F1F5F9" fontFamily="JetBrains Mono, monospace">{c}</text>
                {rows.map((r, k) => <circle key={k} cx={46 + k * 14} cy={i * 16 + 9} r={4.5} fill={r[i] === "1" ? "#FF2D95" : "none"} stroke={r[i] === "1" ? "#FF2D95" : "#3A4488"} />)}
              </g>
            ))}
          </svg>
        </figure>
      ))}
      <p className="small muted">Checks and the data qubits they compare: {Object.entries<number[]>(ev.check_qubits).map(([c, qs]) => `${c}: ${qs.join(", ")}`).join(" · ")}.</p>
      <DataTable t={ev} label="Syndrome statistics per device" />
    </Panel>
  );
}

export function ChoiceWorkspace() {
  const { mission, run, last, history, state, wallet } = useGame();
  const ui = mission!.ui as Json;
  const dims = Object.entries<Json[]>(ui.dims);
  const [sel, setSel] = useState<Record<string, string>>(() => Object.fromEntries(dims.map(([k, opts]) => [k, opts[0].value])));
  const key = dims.map(([k]) => sel[k]).join("|");
  const out: Json | null = last && last.key === key ? last : null;
  const canRun = state === "strategy_configuration" && !!wallet;
  const pre = mission!.outcomes[key];
  const cost = pre?.units && Object.keys(pre.units).length ? Object.entries<number>(pre.units).map(([k, v]) => `${v.toLocaleString("en")} ${k.replace(/_/g, " ")}`).join(", ") : "no resource cost";
  const amb = ui.ambiguity as Json | undefined;
  return (
    <div className="grid2">
      <div>
        <Panel title="Your decision" accent="purple">
          <p><ScientificText text={ui.question} /></p>
          {ui.lattice && <LatticeChoice lattice={ui.lattice} pick={sel.decision ?? null} />}
          {ui.evidence && <Evidence ev={ui.evidence} />}
          {dims.map(([k, opts]) => (
            <fieldset key={k} className="choice-dim">
              <legend>{ui.dim_labels?.[k] ?? k}</legend>
              <div className="row" role="radiogroup" aria-label={ui.dim_labels?.[k] ?? k}>
                {opts.map((o) => (
                  <label key={o.value} className="radio"><input type="radio" name={`dim-${k}`} checked={sel[k] === o.value} onChange={() => setSel((s) => ({ ...s, [k]: o.value }))} /> {o.label}</label>
                ))}
              </div>
            </fieldset>
          ))}
          <p className="small muted">Cost of this choice: {cost}.</p>
          <button className="primary" disabled={!canRun || !pre} onClick={() => run(key)}><Icon name="play" /> Execute</button>
          <p className="model-limits small"><strong>What this model can and cannot tell you.</strong> {ui.model_limits}</p>
        </Panel>
        {ui.chart && (
          <Panel title={ui.chart.title}>
            <LineChart series={ui.chart.series} xLabel={ui.chart.x} yLabel={ui.chart.y} logY={!!ui.chart.log_y} logX={!!ui.chart.log_x} threshold={ui.chart.threshold}
              highlight={out ? Number(out.choice?.depth ?? out.choice?.shots ?? NaN) : undefined} />
          </Panel>
        )}
        {ui.table && (
          <Details title="Every option, side by side (exact)">
            <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Comparison table (scrollable)"><table className="tbl">
              <thead><tr>{ui.table.columns.map((c: string) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{ui.table.rows.map((r: Json[], i: number) => <tr key={i}>{r.map((v, j) => <td key={j} className="mono">{fmtMetric(v, ui.table.fmt[j])}</td>)}</tr>)}</tbody>
            </table></div>
          </Details>
        )}
      </div>
      <div>
        {out ? (
          <Panel title="Outcome" accent="cyan">
            <div className="metrics">{(out.metrics as Json[]).map((x) => <Metric key={x.label} label={x.label} value={fmtMetric(x.value, x.fmt)} />)}</div>
            {out.comparison && <><h4>Both decoders on both devices (same error samples)</h4><DataTable t={out.comparison} label="Decoder comparison" /></>}
            {amb && (
              <Details title="Why: every error behind these alarms, by logical class" open>
                <p className="small">Exact posterior: class of correction A {fmtMetric(amb.posterior[String(amb.lightest_class)], "pct")}, the other class {fmtMetric(amb.posterior[String(1 - amb.lightest_class)], "pct")}.</p>
                <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Number of errors per weight and class"><table className="tbl">
                  <thead><tr><th>flips</th><th>errors in A's class</th><th>errors in the other class</th></tr></thead>
                  <tbody>{[...new Set([...Object.keys(amb.histogram["0"]), ...Object.keys(amb.histogram["1"])].map(Number))].sort((x, y) => x - y).slice(0, 6).map((w) => (
                    <tr key={w}><td>{w}</td><td className="mono">{amb.histogram[String(amb.lightest_class)][String(w)] ?? 0}</td><td className="mono">{amb.histogram[String(1 - amb.lightest_class)][String(w)] ?? 0}</td></tr>))}</tbody>
                </table></div>
                <p className="muted small">Lighter errors are more likely one by one, but a class with many slightly heavier errors can be more likely in total.</p>
              </Details>
            )}
            <h4>Your runs</h4>
            <ul className="small">{history.map((h) => <li key={h.n}>run {h.n}: {Object.values<string>(h.outcome.choice ?? {}).join(" · ")} — {h.outcome.success ? "goal met" : "goal missed"}</li>)}</ul>
          </Panel>
        ) : (
          <Panel title="Outcome"><p className="muted">Choose and press Execute. Every option was computed by the project's engine; nothing is interpolated.</p></Panel>
        )}
        {out && <ResultPanel outcome={out} />}
      </div>
    </div>
  );
}
