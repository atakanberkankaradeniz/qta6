import { useEffect, useMemo, useState } from "react";
import { Icon } from "../art";
import { Details, Metric, Panel } from "../components/common";
import { checkCrisisPlan, crisisEstimates, playCrisisRound, qubitsOf, reservedCredits, startCrisis, type CrisisPlan, type CrisisResult, type CrisisState } from "../crisis";
import { safeStorage, type Json } from "../engine";

const BEST_KEY = "qta6.crisis.best";
const pct = (x: number, n = 2) => `${(100 * x).toFixed(n)} %`;
const METHOD: Record<string, string> = { unmitigated: "no mitigation", readout: "readout correction", zne_readout: "ZNE + readout correction" };
const DISTRICT: Record<string, string> = { neon_labs: "Neon Labs · detection", sunset_bay: "Sunset Bay · mitigation", quantum_core: "Quantum Core · memory" };

/** Crisis management: several rounds, three districts that must stay running, one shared pool of qubits and shots, credits that carry over,
 *  noise that drifts every round and a calibration that ages. Plans are made on the estimates of the last calibration; the outcome is the
 *  engine's result under the true noise of the round. */
export function Crisis({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<Json | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("data/crisis.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`crisis data HTTP ${r.status}`)))).then((j) => { if (live) setData(j); }).catch((e) => { if (live) setErr(String(e)); });
    return () => { live = false; };
  }, []);
  if (err) return <Panel accent="warning" title="Crisis mode unavailable"><p>{err}</p><button onClick={onClose}>Back</button></Panel>;
  if (!data) return <p className="muted">Loading the crisis scenario…</p>;
  return <CrisisGame data={data} onClose={onClose} />;
}

export function CrisisGame({ data, onClose }: { data: Json; onClose: () => void }) {
  const R: number = data.rounds.length;
  const [st, setSt] = useState<CrisisState>(() => startCrisis(data));
  const [log, setLog] = useState<CrisisResult[]>([]);
  const [plan, setPlan] = useState<CrisisPlan>({ calibrate: false, sentinels: 1, mitigation: "readout|2000", distance: 3 });
  const done = st.round >= R;
  const cal = plan.calibrate ? st.round : st.calibrated;
  const est = done ? null : crisisEstimates(data, cal, plan);
  const why = done ? null : checkCrisisPlan(data, st, plan);
  const reserve = done ? 0 : reservedCredits(data, st, plan);
  const [method, mShots] = plan.mitigation.split("|");
  const qubits = plan.sentinels + qubitsOf(plan.distance);
  const shots = est ? (plan.calibrate ? data.calibration.shots : 0) + Number(mShots) + est.detection.raw_shots : 0;
  const tgt = data.targets;
  const last = log[log.length - 1];
  const won = st.operational >= data.win.min_operational;
  useEffect(() => {
    if (!done) return;
    try { const s = safeStorage(); const best = Number(s?.getItem(BEST_KEY) ?? 0); if (st.operational > best) s?.setItem(BEST_KEY, String(st.operational)); } catch { /* no storage */ }
  }, [done, st.operational]);
  const best = useMemo(() => { try { return Number(safeStorage()?.getItem(BEST_KEY) ?? 0); } catch { return 0; } }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = () => { if (why) return; const r = playCrisisRound(data, st, plan); setSt(r.state); setLog((l) => [...l, r.result]); setPlan((p) => ({ ...p, calibrate: false })); };
  const reset = () => { setSt(startCrisis(data)); setLog([]); };
  const age = st.round - st.calibrated;
  const set = <K extends keyof CrisisPlan>(k: K, v: CrisisPlan[K]) => setPlan((p) => ({ ...p, [k]: v }));
  const opt = data.options;
  return (
    <div className="crisis">
      <div className="row"><button onClick={onClose}>← Back</button><h2 style={{ margin: 0 }}>Crisis mode</h2>
        <span className="chip">round {Math.min(st.round + 1, R)} / {R}</span><span className="chip">credits {st.credits.toFixed(1)} / {data.credits}</span>
        <span className="chip">districts kept running {st.operational} / {3 * R}</span>{best > 0 && <span className="chip">your best {best} / {3 * R}</span>}</div>
      <p className="small">Keep Neon Labs, Sunset Bay and Quantum Core running for {R} rounds. Each round they share {data.pools.qubits} qubits and {data.pools.shots.toLocaleString("en")} shots;
        credits carry over between rounds. The device drifts every round. You plan with the numbers of your <strong>last calibration</strong>; what happens is decided by today's true noise.</p>
      {!done && (
        <div className="grid2">
          <div>
            <Panel title={`Round ${st.round + 1}: device drift ×${data.rounds[st.round].drift} since the start`} accent="purple">
              <label className="radio crisis-cal"><input type="checkbox" checked={plan.calibrate} onChange={(e) => set("calibrate", e.target.checked)} />
                Refresh calibration now ({data.calibration.shots.toLocaleString("en")} shots and one calibration's credits). Your numbers are from round {st.calibrated + 1}{age ? `, ${age} round${age > 1 ? "s" : ""} old` : " (current)"}.</label>
              <fieldset className="choice-dim"><legend>Neon Labs: sentinels (ancilla qubits)</legend>
                <div className="row" role="radiogroup" aria-label="Neon Labs sentinels">{opt.sentinels.map((k: number) => <label key={k} className="radio"><input type="radio" name="crisis-k" checked={plan.sentinels === k} onChange={() => set("sentinels", k)} /> {k}</label>)}</div>
                {est && <p className="small mono">estimate: F = {est.detection.fidelity.toFixed(4)}, κ = {est.detection.acceptance.toFixed(3)}, {est.detection.raw_shots} raw shots · target F ≥ {tgt.fidelity}, κ ≥ {tgt.acceptance}</p>}
              </fieldset>
              <fieldset className="choice-dim"><legend>Sunset Bay: mitigation and its shots</legend>
                <div className="row" role="radiogroup" aria-label="Sunset Bay method">{opt.methods.map((m: string) => <label key={m} className="radio"><input type="radio" name="crisis-m" checked={method === m} onChange={() => set("mitigation", `${m}|${mShots}`)} /> {METHOD[m]}</label>)}</div>
                <label>shots <select aria-label="Sunset Bay shots" value={mShots} onChange={(e) => set("mitigation", `${method}|${e.target.value}`)}>{opt.shots.map((t: number) => <option key={t} value={t}>{t}</option>)}</select></label>
                {est && <p className="small mono">estimate: MSE = {est.mitigation.mse_ratio.toFixed(3)}× unmitigated · target ≤ {tgt.mse_ratio}× (readout correction uses the round-{cal + 1} confusion matrix)</p>}
              </fieldset>
              <fieldset className="choice-dim"><legend>Quantum Core: code distance of the memory</legend>
                <div className="row" role="radiogroup" aria-label="Quantum Core distance">{opt.distances.map((d: number) => <label key={d} className="radio"><input type="radio" name="crisis-d" checked={plan.distance === d} onChange={() => set("distance", d)} /> d = {d} ({qubitsOf(d)} qubits)</label>)}</div>
                {est && <p className="small mono">estimate: p_L = {pct(est.memory.p_logical, 3)}, 95% upper {pct(est.memory.wilson95[1], 3)} · target ≤ {pct(tgt.p_logical, 1)}</p>}
              </fieldset>
              <div className="metrics">
                <Metric label="qubits (pool)" value={`${qubits} / ${data.pools.qubits}`} tone={qubits > data.pools.qubits ? "bad" : undefined} />
                <Metric label="shots, estimated (pool)" value={`${shots.toLocaleString("en")} / ${data.pools.shots.toLocaleString("en")}`} tone={shots > data.pools.shots ? "bad" : undefined} />
                <Metric label="credits reserved this round" value={`${reserve.toFixed(1)} of ${st.credits.toFixed(1)}`} tone={reserve > st.credits ? "bad" : undefined} hint="Reserved for the worst case: detection may use every shot left in the pool." />
              </div>
              {why && <p className="warn" role="status"><Icon name="warn" /> Not possible: {why}.</p>}
              <button className="primary" disabled={!!why} onClick={run}><Icon name="play" /> Run round {st.round + 1}</button>
            </Panel>
          </div>
          <div>{last ? <RoundReport r={last} data={data} /> : <Panel title="How it works"><p className="small">Every number is the engine's result for this round's drifted noise: exact density matrices for detection, repeated Monte Carlo trials for mitigation, Stim and PyMatching for the memory. Calibrating costs shots and credits today; skipping it means planning on old numbers and correcting readout with an old confusion matrix tomorrow.</p></Panel>}</div>
        </div>
      )}
      {done && (
        <Panel title={won ? "The city held" : "The city did not hold"} accent={won ? "success" : "warning"}>
          <p role="status"><strong>{st.operational} of {3 * R}</strong> district-rounds kept running (needed: {data.win.min_operational}). Credits left: {st.credits.toFixed(1)}.</p>
          <p className="small">The best possible result in this scenario is {data.solver.max_operational} of {data.solver.of} (found by an exact search over every plan sequence).</p>
          <button className="primary" onClick={reset}>Play the crisis again</button>
        </Panel>
      )}
      {log.length > 0 && (
        <Details title="Round log: estimate against the true outcome">
          <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Crisis round log (scrollable)"><table className="tbl">
            <thead><tr><th>round</th><th>calibration from</th><th>Neon Labs</th><th>Sunset Bay</th><th>Quantum Core</th><th>credits</th></tr></thead>
            <tbody>{log.map((r) => <tr key={r.round}><td>{r.round + 1}</td><td>round {r.calibrated_round + 1}</td>
              {(["neon_labs", "sunset_bay", "quantum_core"] as const).map((k) => <td key={k}>{r.operational[k] ? "✔ running" : "✘ down"}</td>)}<td className="mono">{r.credits.toFixed(1)}</td></tr>)}</tbody>
          </table></div>
        </Details>
      )}
      <p className="muted small">{data.notes.scope}</p>
    </div>
  );
}

function RoundReport({ r, data }: { r: CrisisResult; data: Json }) {
  const t = r.true, tgt = data.targets;
  return (
    <Panel title={`Round ${r.round + 1}: what really happened`} accent={r.n_operational === 3 ? "success" : "warning"}>
      <ul className="conds">
        {(["neon_labs", "sunset_bay", "quantum_core"] as const).map((k) => (
          <li key={k} className={r.operational[k] ? "ok" : "bad"}><Icon name={r.operational[k] ? "check" : "cross"} label={r.operational[k] ? "running" : "down"} />
            <span><strong>{DISTRICT[k]}</strong> — {k === "neon_labs" ? (r.ran_out_of_shots ? `ran out of shots (needed ${t.raw_shots})` : `F = ${t.fidelity.toFixed(4)}, κ = ${t.acceptance.toFixed(3)} (target ${tgt.fidelity}, ${tgt.acceptance})`)
              : k === "sunset_bay" ? `MSE ${t.mse_ratio.toFixed(3)}× unmitigated (target ≤ ${tgt.mse_ratio}×)` : `p_L ${pct(t.p_logical, 3)}, upper ${pct(t.p_logical_upper, 3)} (target ≤ ${pct(tgt.p_logical, 1)})`}</span></li>
        ))}
      </ul>
      <p className="small">Spent {r.credits.toFixed(1)} credits. {r.calibrated_round === r.round ? "You calibrated this round: the estimates were current." : `Your estimates were from round ${r.calibrated_round + 1}; the device had drifted since.`}</p>
    </Panel>
  );
}

