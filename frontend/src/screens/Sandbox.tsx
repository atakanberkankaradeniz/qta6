import { useEffect, useRef, useState } from "react";
import { LineChart, type Series } from "../components/charts";
import { Details, Metric, Panel } from "../components/common";
import { normalizeApiBase } from "../config";
import { safeStorage, type Json } from "../engine";
import { useGame } from "../store";

// Scientific sandbox: live experiments through the optional Python API (never on the static site). Single runs, parameter sweeps with
// Wilson intervals, side-by-side comparisons under the same conditions, a saved comparison list, and JSON / CSV / SVG export.

const SAVED_KEY = "qta6.sandbox.saved";
const MAX_SAVED = 20;
type Tab = "detection" | "mitigation" | "correction";
export interface SweepRecord { id: string; label: string; kind: Tab; created: string; model: string; columns: string[]; rows: (string | number)[][]; series: Series[]; xLabel: string; yLabel: string; logX?: boolean; logY?: boolean }

/** Wilson 95% interval (same formula as qta6.statistics.intervals.wilson_interval). */
export function wilson(k: number, n: number, z = 1.959963984540054): [number, number] {
  if (n <= 0) return [0, 1];
  const p = k / n, d = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [k === 0 ? 0 : Math.max(0, c - h), k === n ? 1 : Math.min(1, c + h)];
}

/** RFC 4180 CSV: quotes fields that contain commas, quotes or line breaks. */
export function toCsv(columns: string[], rows: (string | number)[][]): string {
  const q = (v: string | number) => { const s = String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [columns, ...rows].map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
}

export function loadSaved(): SweepRecord[] {
  try { const s = safeStorage()?.getItem(SAVED_KEY); const v = s ? JSON.parse(s) : []; return Array.isArray(v) ? v.slice(0, MAX_SAVED) : []; } catch { return []; }
}
const storeSaved = (v: SweepRecord[]) => { try { safeStorage()?.setItem(SAVED_KEY, JSON.stringify(v.slice(0, MAX_SAVED))); } catch { /* quota */ } };

function download(name: string, type: string, text: string) {
  const b = new Blob([text], { type }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function SweepView({ rec, onSave, saved }: { rec: SweepRecord; onSave?: () => void; saved?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const svg = () => box.current?.querySelector("svg")?.outerHTML ?? "";
  return (
    <div>
      <p className="small"><strong>Model:</strong> {rec.model}</p>
      <div ref={box}><LineChart series={rec.series} xLabel={rec.xLabel} yLabel={rec.yLabel} logX={rec.logX} logY={rec.logY} /></div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Sweep results (scrollable)"><table className="tbl"><thead><tr>{rec.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rec.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="mono">{typeof v === "number" ? (Math.abs(v) < 1e-3 && v !== 0 ? v.toExponential(3) : Number(v.toPrecision(5)).toString()) : v}</td>)}</tr>)}</tbody></table></div>
      <div className="row">
        <button onClick={() => download(`qta6-${rec.kind}-sweep.csv`, "text/csv", toCsv(rec.columns, rec.rows))}>Export CSV</button>
        <button onClick={() => download(`qta6-${rec.kind}-sweep.json`, "application/json", JSON.stringify(rec, null, 1))}>Export JSON</button>
        <button onClick={() => download(`qta6-${rec.kind}-sweep.svg`, "image/svg+xml", svg())}>Export chart (SVG)</button>
        {onSave && <button onClick={onSave} disabled={saved}>{saved ? "Saved to the comparison list" : "Save to the comparison list"}</button>}
      </div>
    </div>
  );
}

export function Sandbox({ onClose }: { onClose: () => void }) {
  const { apiState, apiBase, recheckApi } = useGame();
  const online = apiState === "online";
  useEffect(() => { if (apiState === "unknown") void recheckApi(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- one quiet probe when the Sandbox opens
  const [tab, setTab] = useState<Tab>("detection");
  const [res, setRes] = useState<Json | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [endpoint, setEndpoint] = useState(apiBase ?? "");
  const [checking, setChecking] = useState(false);
  const [f, setF] = useState({ n: 4, depth: 6, seed: 3, checks: "0,2", checksB: "0,1,2", p2: "gate_dominated", t: 0, shots: 4000, trials: 100, distance: 3, rounds: 3, p: 0.005, cshots: 5000, scales: "1,3", readout: "none",
    pList: "0.002,0.004,0.006,0.008,0.01", dists: "3,5,7", policy: "d", fixedRounds: 3, seeds: 3, sweepShots: 20000,
    totals: "2000,4000,8000,16000", aReadout: "tensor", aScales: "1", bReadout: "tensor", bScales: "1,3,5", bExtrap: "richardson" });
  const [sweep, setSweep] = useState<SweepRecord | null>(null);
  const [saved, setSaved] = useState<SweepRecord[]>(() => loadSaved());
  const [overlay, setOverlay] = useState<string[]>([]);
  const call = async (path: string, body: unknown): Promise<Json> => {
    const r = await fetch(`${apiBase ?? ""}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail));
    return j;
  };
  const guard = async (fn: () => Promise<void>) => {
    if (busy) return; // no duplicate submissions
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr(String(e)); } finally { setBusy(false); setProgress(null); }
  };
  const checksOf = (s: string) => s.split(",").filter(Boolean).map(Number);
  const detBody = (checks: string) => ({ payload: { n: f.n, depth: f.depth, seed: f.seed }, profile: f.p2, checks: checksOf(checks), t_count: f.t });
  const mitBody = (readout: string, scales: string, extrapolation: string, total: number) => ({ n: 3, depth: 2, seed: f.seed, profile: f.p2 === "clean" ? "gate_dominated" : f.p2, total_shots: total, trials: f.trials, readout, scales: scales.split(",").map(Number), extrapolation });
  const run = () => guard(async () => {
    setRes(null);
    if (tab === "detection") setRes(await call("/api/detection/evaluate", detBody(f.checks)));
    if (tab === "mitigation") setRes(await call("/api/mitigation/evaluate", { n: 3, depth: 2, seed: f.seed, profile: f.p2, total_shots: f.shots, trials: f.trials, readout: f.readout, scales: f.scales.split(",").map(Number), extrapolation: "linear" }));
    if (tab === "correction") setRes(await call("/api/correction/evaluate", { distance: f.distance, rounds: f.rounds, p: f.p, shots: f.cshots }));
  });
  const runSweep = () => guard(async () => {
    setSweep(null);
    const stamp = new Date().toISOString();
    if (tab === "correction") {
      const ps = f.pList.split(",").map(Number).filter((x) => x > 0 && x <= 0.05);
      const ds = f.dists.split(",").map(Number).filter((d) => [3, 5, 7].includes(d));
      const rows: (string | number)[][] = [], series: Series[] = [];
      let k = 0;
      for (const d of ds) {
        const pts: [number, number][] = [], band: [number, number, number][] = [];
        for (const p of ps) {
          let fails = 0, n = 0;
          const per: number[] = [];
          for (let s = 0; s < f.seeds; s++) {
            setProgress(`distance ${d}, p = ${p}, seed ${s + 1} of ${f.seeds} (${++k} of ${ds.length * ps.length * f.seeds} runs)`);
            const r = await call("/api/correction/evaluate", { distance: d, rounds: f.policy === "d" ? d : f.fixedRounds, p, shots: f.sweepShots, seed: 1 + 101 * s });
            fails += r.result.failures; n += r.result.trials; per.push(r.result.failures);
          }
          const [lo, hi] = wilson(fails, n);
          pts.push([p, fails / n]); band.push([p, lo, hi]);
          rows.push([d, f.policy === "d" ? d : f.fixedRounds, p, n, fails, fails / n, lo, hi, per.join(" ")]);
        }
        series.push({ name: `d = ${d}`, pts, band });
      }
      setSweep({ id: stamp, label: `correction sweep ${stamp.slice(0, 16)}`, kind: "correction", created: stamp, xLabel: "physical error p", yLabel: "logical failure", logX: true, logY: true, series, rows,
        model: `Stim rotated surface-code memory (Z basis), uniform circuit-level depolarizing noise p on gates, resets, measurements and idle data; rounds ${f.policy === "d" ? "= d (grow with the distance)" : `fixed at ${f.fixedRounds}`}; PyMatching on the detector error model; ${f.seeds} independent seeds × ${f.sweepShots.toLocaleString("en")} shots per point, pooled; bands are Wilson 95% intervals. Zero failures give an upper bound only.`,
        columns: ["distance", "rounds", "p", "shots", "failures", "p_L", "wilson_low", "wilson_high", "failures_per_seed"] });
    } else if (tab === "mitigation") {
      const totals = f.totals.split(",").map(Number).filter((t) => t >= 500 && t <= 50000);
      const A = { readout: f.aReadout, scales: f.aScales, extrap: "richardson" }, B = { readout: f.bReadout, scales: f.bScales, extrap: f.bExtrap };
      const name = (m: typeof A) => `${m.readout === "tensor" ? "readout" : "no readout"} + scales ${m.scales}${m.scales.includes(",") ? ` (${m.extrap})` : ""}`;
      const sA: [number, number][] = [], sB: [number, number][] = [], sU: [number, number][] = [], rows: (string | number)[][] = [];
      for (const [i, t] of totals.entries()) {
        setProgress(`total ${t} shots (${i + 1} of ${totals.length})`);
        const a = await call("/api/mitigation/evaluate", mitBody(A.readout, A.scales, A.extrap, t));
        const b = await call("/api/mitigation/evaluate", mitBody(B.readout, B.scales, B.extrap, t));
        const ma = a.result.strategy.summary.mse, mb = b.result.strategy.summary.mse, mu = a.result.unmitigated.mse;
        sA.push([t, ma]); sB.push([t, mb]); sU.push([t, mu]);
        rows.push([t, mu, ma, a.result.strategy.summary.bias, mb, b.result.strategy.summary.bias, f.trials]);
      }
      setSweep({ id: stamp, label: `mitigation A vs B ${stamp.slice(0, 16)}`, kind: "mitigation", created: stamp, xLabel: "total shots", yLabel: "MSE", logX: true, logY: true,
        series: [{ name: `A: ${name(A)}`, pts: sA }, { name: `B: ${name(B)}`, pts: sB }, { name: "unmitigated", pts: sU }], rows,
        model: `Same task (3 qubits, depth 2, seed ${f.seed}), profile ${f.p2}, same total shot budget per point with calibration and pilot shots charged, ${f.trials} repeated trials per point and the same random streams for A and B.`,
        columns: ["total_shots", "mse_unmitigated", "mse_A", "bias_A", "mse_B", "bias_B", "trials"] });
    } else {
      setProgress("placement A");
      const a = await call("/api/detection/evaluate", detBody(f.checks));
      setProgress("placement B");
      const b = await call("/api/detection/evaluate", detBody(f.checksB));
      const pick = (r: Json) => [r.result.postselected_fidelity, r.result.acceptance, r.result.unprotected_fidelity, r.result.extra_two_qubit_gates, r.result.ancilla_qubits];
      setSweep({ id: stamp, label: `detection A vs B ${stamp.slice(0, 16)}`, kind: "detection", created: stamp, xLabel: "placement", yLabel: "fidelity", series: [],
        rows: [[`A: [${f.checks}]`, ...pick(a)], [`B: [${f.checksB}]`, ...pick(b)]],
        model: `Same payload (n = ${f.n}, depth ${f.depth}, seed ${f.seed}) and profile ${f.p2}; exact density-matrix evaluation, so no sampling error.`,
        columns: ["placement", "postselected_fidelity", "acceptance", "unprotected_fidelity", "extra_two_qubit_gates", "ancillas"] });
    }
  });
  const saveSweep = () => { if (!sweep) return; const next = [sweep, ...saved.filter((s) => s.id !== sweep.id)].slice(0, MAX_SAVED); setSaved(next); storeSaved(next); };
  const removeSaved = (id: string) => { const next = saved.filter((s) => s.id !== id); setSaved(next); storeSaved(next); setOverlay((o) => o.filter((x) => x !== id)); };
  const chosen = saved.filter((s) => overlay.includes(s.id) && s.series.length);
  const download1 = () => download("qta6-experiment.json", "application/json", JSON.stringify(res, null, 1));
  const check = async () => { setChecking(true); await recheckApi(normalizeApiBase(endpoint) ?? (endpoint.trim() === "" ? (apiBase ?? null) : null)); setChecking(false); };
  const s = (k: keyof typeof f) => ({ value: f[k] as never });
  const num = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: +e.target.value });
  const txt = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const summary = res ? summarize(tab, res.result) : [];
  return (
    <div>
      <div className="row"><button onClick={onClose}>← Back</button><h2 style={{ margin: 0 }}>Scientific sandbox</h2>
        <span className={`badge ${online ? "" : "warn"}`}>{online ? "⏺ live computation via the Python API" : "API not reachable"}</span></div>
      {!online && (
        <Panel accent="warning" title="Live sandbox unavailable">
          <p>The sandbox runs <strong>new</strong> simulations through the project's Python API. None is reachable from this page, so no request is being repeated. The campaign does not need it: the precomputed campaign is fully playable offline, and its results were produced by the same engine.</p>
          <p className="small">Start it locally with <code>uvicorn qta6.api.app:app --port 8000</code>, then enter its address below (the development server proxies <code>/api</code> automatically).</p>
        </Panel>
      )}
      <Panel title="API endpoint">
        <div className="row"><label>Base URL <input aria-label="API base URL" style={{ minWidth: 260 }} placeholder="http://127.0.0.1:8000" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} /></label>
          <button onClick={() => void check()} disabled={checking}>{checking ? "Checking…" : "Check connection"}</button></div>
      </Panel>
      <div className="row" role="tablist">{(["detection", "mitigation", "correction"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className="tab" onClick={() => { setTab(t); setRes(null); setSweep(null); }}>{t}</button>)}</div>
      <div className="grid2">
        <Panel title="Single run">
          {tab === "detection" && <div className="form">
            <label>qubits<input type="number" min={2} max={6} {...s("n")} onChange={num("n")} /></label>
            <label>depth<input type="number" min={1} max={12} {...s("depth")} onChange={num("depth")} /></label>
            <label>seed<input type="number" {...s("seed")} onChange={num("seed")} /></label>
            <label>check qubits<input {...s("checks")} onChange={txt("checks")} /></label>
            <label>T gates<input type="number" min={0} max={6} {...s("t")} onChange={num("t")} /></label>
            <label>noise profile<select {...s("p2")} onChange={txt("p2")}>{["clean", "gate_dominated", "readout_dominated", "relaxation_dominated", "dephasing_dominated", "coherent_control"].map((p) => <option key={p}>{p}</option>)}</select></label></div>}
          {tab === "mitigation" && <div className="form">
            <label>total shots<input type="number" min={500} max={50000} {...s("shots")} onChange={num("shots")} /></label>
            <label>trials<input type="number" min={10} max={300} {...s("trials")} onChange={num("trials")} /></label>
            <label>scales<select {...s("scales")} onChange={txt("scales")}><option>1</option><option>1,3</option><option>1,3,5</option></select></label>
            <label>readout<select {...s("readout")} onChange={txt("readout")}><option>none</option><option>tensor</option></select></label>
            <label>noise profile<select {...s("p2")} onChange={txt("p2")}>{["gate_dominated", "readout_dominated", "relaxation_dominated"].map((p) => <option key={p}>{p}</option>)}</select></label></div>}
          {tab === "correction" && <div className="form">
            <label>distance<select {...s("distance")} onChange={num("distance")}><option>3</option><option>5</option><option>7</option></select></label>
            <label>rounds<input type="number" min={1} max={9} {...s("rounds")} onChange={num("rounds")} /></label>
            <label>physical error p<input type="number" step={0.001} min={0.0005} max={0.05} {...s("p")} onChange={num("p")} /></label>
            <label>shots<input type="number" min={100} max={50000} {...s("cshots")} onChange={num("cshots")} /></label></div>}
          <div className="row"><button className="primary" disabled={!online || busy} onClick={() => void run()}>{busy ? "Computing…" : "Run live"}</button></div>
          {res && <div className="sandbox-result"><p className="badge">⏺ computed live · experiment {res.experiment_id} · {res.provenance.kind} · {res.provenance.runtime_s?.toFixed(2)} s</p>
            {summary.length > 0 && <div className="metrics">{summary.map(([l, v]) => <Metric key={l} label={l} value={v} />)}</div>}
            <Details title="Full result (JSON)"><pre className="json">{JSON.stringify(res.result, null, 1)}</pre></Details>
            <button onClick={download1}>Export JSON</button></div>}
        </Panel>
        <Panel title={tab === "correction" ? "Sweep: logical failure against p for several distances" : tab === "mitigation" ? "Compare two methods across shot budgets" : "Compare two sentinel placements"}>
          {tab === "correction" && <div className="form">
            <label>p values<input aria-label="p values" {...s("pList")} onChange={txt("pList")} /></label>
            <label>distances<input aria-label="distances" {...s("dists")} onChange={txt("dists")} /></label>
            <label>round policy<select aria-label="round policy" {...s("policy")} onChange={txt("policy")}><option value="d">rounds = d</option><option value="fixed">fixed rounds</option></select></label>
            {f.policy === "fixed" && <label>rounds<input type="number" min={1} max={9} {...s("fixedRounds")} onChange={num("fixedRounds")} /></label>}
            <label>shots per run<input type="number" min={100} max={50000} {...s("sweepShots")} onChange={num("sweepShots")} /></label>
            <label>independent seeds<input type="number" min={1} max={10} {...s("seeds")} onChange={num("seeds")} /></label></div>}
          {tab === "mitigation" && <div className="form">
            <label>total shots<input aria-label="total shots list" {...s("totals")} onChange={txt("totals")} /></label>
            <label>A readout<select {...s("aReadout")} onChange={txt("aReadout")}><option>none</option><option>tensor</option></select></label>
            <label>A scales<select {...s("aScales")} onChange={txt("aScales")}><option>1</option><option>1,3</option><option>1,3,5</option></select></label>
            <label>B readout<select {...s("bReadout")} onChange={txt("bReadout")}><option>none</option><option>tensor</option></select></label>
            <label>B scales<select {...s("bScales")} onChange={txt("bScales")}><option>1</option><option>1,3</option><option>1,3,5</option></select></label>
            <label>B extrapolation<select {...s("bExtrap")} onChange={txt("bExtrap")}><option>richardson</option><option>linear</option></select></label></div>}
          {tab === "detection" && <div className="form">
            <label>placement A<input aria-label="placement A" {...s("checks")} onChange={txt("checks")} /></label>
            <label>placement B<input aria-label="placement B" {...s("checksB")} onChange={txt("checksB")} /></label></div>}
          <button className="primary" disabled={!online || busy} onClick={() => void runSweep()}>{busy ? "Computing…" : tab === "correction" ? "Run sweep" : "Run comparison"}</button>
          {progress && <p className="small mono" role="status">{progress}</p>}
          {sweep && <SweepView rec={sweep} onSave={saveSweep} saved={saved.some((x) => x.id === sweep.id)} />}
        </Panel>
      </div>
      {err && <p className="notice" role="alert">{err}</p>}
      <Panel title={`Comparison list (${saved.length})`}>
        {!saved.length ? <p className="muted small">Saved sweeps and comparisons appear here (kept in this browser) and can be drawn together.</p> : (
          <>
            <ul className="saved-list">{saved.map((x) => (
              <li key={x.id}><label className="radio"><input type="checkbox" checked={overlay.includes(x.id)} disabled={!x.series.length} onChange={(e) => setOverlay((o) => (e.target.checked ? [...o, x.id] : o.filter((y) => y !== x.id)))} /> {x.label} <span className="muted small">({x.kind})</span></label>
                <button className="small" onClick={() => download(`qta6-${x.kind}.csv`, "text/csv", toCsv(x.columns, x.rows))}>CSV</button>
                <button className="small" onClick={() => removeSaved(x.id)}>Remove</button></li>))}</ul>
            {chosen.length > 0 && (new Set(chosen.map((c) => c.kind)).size > 1 ? <p className="warn small">Only results of the same kind can share axes.</p> :
              <LineChart series={chosen.flatMap((c) => c.series.map((sr) => ({ ...sr, name: `${sr.name} · ${c.label.slice(-16)}` })))} xLabel={chosen[0].xLabel} yLabel={chosen[0].yLabel} logX={chosen[0].logX} logY={chosen[0].logY} />)}
          </>
        )}
      </Panel>
    </div>
  );
}

function summarize(tab: Tab, r: Json): [string, string][] {
  if (!r || typeof r !== "object") return [];
  const n = (x: unknown, d = 4) => (typeof x === "number" ? (Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(2) : x.toFixed(d)) : "n/a");
  if (tab === "correction" && r.estimate) {
    const [lo, hi] = r.estimate.wilson95 ?? [];
    return [["logical failures", `${r.failures} of ${r.trials}`], ["p_L (95% Wilson)", `${n(r.estimate.p, 5)} [${n(lo, 5)}, ${n(hi, 5)}]`], ["qubits / rounds", `${r.active_qubits} / ${r.rounds}`], ["decode time per shot (this machine)", `${n(r.decode_us_per_shot, 1)} µs`]];
  }
  if (tab === "mitigation" && r.strategy) {
    const s = r.strategy.summary;
    return [["MSE", n(s.mse)], ["bias", n(s.bias)], ["variance", n(s.variance)], ["unmitigated MSE", n(r.unmitigated?.mse)]];
  }
  if (tab === "detection" && r.postselected_fidelity !== undefined) {
    return [["post-selected fidelity", n(r.postselected_fidelity)], ["acceptance", n(r.acceptance, 3)], ["unprotected fidelity", n(r.unprotected_fidelity)], ["extra two-qubit gates", String(r.extra_two_qubit_gates)]];
  }
  return [];
}
