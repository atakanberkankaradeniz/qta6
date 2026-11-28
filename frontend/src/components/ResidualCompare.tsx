import type { Json, Residual, XCheck } from "../engine";
import { residualAnalysis } from "../engine";
import { layoutInstance } from "./DecoderWorkspace";

// "A clean syndrome is not a saved qubit", drawn: for corrections that silence the same alarms, the operator left behind
// (true error x correction) is either a product of X-type checks (harmless: it acts trivially on every code state) or a logical X
// running from one boundary to the other (the stored qubit is flipped). The two reference corrections and the residuals come from the
// Python engine (qta6.correction.manual.residual_analysis); the player's own residual uses the same algorithm, conformance-tested.

const VERDICT: Record<Residual["class"], string> = {
  stabilizer: "Error × correction is a product of X checks (highlighted): it acts trivially on the code, so the logical qubit is safe.",
  logical: "Error × correction contains a logical X (equivalent to a chain from one boundary to the other). Every alarm is silent, yet the stored qubit is flipped.",
  syndrome_left: "This correction does not silence every alarm, so a residual with defects is left.",
};

function MiniLattice({ inst, ui, hidden, chosen, an, title }: { inst: Json; ui: Json; hidden: number[]; chosen: number[]; an: Residual; title: string }) {
  const lay = layoutInstance(inst, ui);
  const stab = new Set(an.stabilizers ?? []);
  const resid = new Set(an.residual), err = new Set(hidden), corr = new Set(chosen);
  const ok = an.class === "stabilizer";
  // crop to the lattice (the workspace layout leaves room for boundary labels that the small view does not need)
  const xs = [...lay.data.map((d) => d.x), ...Object.values(lay.edge).map((e) => e.x)], ys = [...lay.data.map((d) => d.y), ...Object.values(lay.edge).map((e) => e.y)];
  const m = 40, x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, box = `${x0} ${y0} ${Math.max(...xs) + m - x0} ${Math.max(...ys) + m - y0}`;
  return (
    <figure className={`mini-lattice ${an.class}`}>
      <figcaption><strong>{title}</strong></figcaption>
      <svg viewBox={box} role="img"
        aria-label={`${title}: true error on edges ${[...err].join(", ") || "none"}, correction on ${[...corr].join(", ") || "none"}, residual on ${an.residual.join(", ") || "nothing"}. ${VERDICT[an.class]}`}>
        {lay.plaquettes.map((p, i) => (
          <polygon key={i} points={p.pts} fill={stab.has(i) ? "#FFC857" : p.type === "Z" ? "#0c3340" : "#241a55"} fillOpacity={stab.has(i) ? 0.35 : 1}
            stroke={stab.has(i) ? "#FFC857" : p.type === "Z" ? "#00E5FF" : "#8B5CF6"} strokeWidth={stab.has(i) ? 3 : 1} />
        ))}
        {(inst.edges as Json[]).map((e) => {
          const g = lay.edge[e.id];
          return (
            <g key={e.id}>
              {resid.has(e.id) && <circle cx={g.x} cy={g.y} r={15} fill={ok ? "#FFC857" : "#FF2D95"} fillOpacity={0.45} />}
              <circle cx={g.x} cy={g.y} r={5} fill="#3A4488" />
              {err.has(e.id) && <path d={`M${g.x - 7} ${g.y - 7}l14 14M${g.x + 7} ${g.y - 7}l-14 14`} stroke="#FF2D95" strokeWidth={3} strokeLinecap="round" />}
              {corr.has(e.id) && <circle cx={g.x} cy={g.y} r={11} fill="none" stroke="#00E5FF" strokeWidth={3} />}
            </g>
          );
        })}
      </svg>
      <p className={`small ${ok ? "ok" : "bad"}`}>{VERDICT[an.class]}</p>
    </figure>
  );
}

export function ResidualCompare({ inst, ui, revealed, chosen }: { inst: Json; ui: Json; revealed: Json; chosen: number[] }) {
  const paths = revealed?.paths as Record<string, Json> | undefined;
  const hidden = revealed?.hidden_error as number[] | undefined;
  const checks = ui.x_checks as XCheck[] | undefined;
  if (!hidden || !checks || !ui.geometry) return null;
  const mine = residualAnalysis(inst.edges, checks, hidden, chosen);
  return (
    <div className="residual-compare">
      <h4>Same silent alarms, different fate</h4>
      <p className="small">✕ pink: the error that really happened · ○ cyan: the correction · shaded: what is left, error × correction. Only that leftover operator decides the outcome.</p>
      <div className="mini-grid">
        {paths?.saves && <MiniLattice inst={inst} ui={ui} hidden={hidden} chosen={paths.saves.edges} an={paths.saves as Residual} title="A correction that saves the qubit" />}
        {paths?.trap && <MiniLattice inst={inst} ui={ui} hidden={hidden} chosen={paths.trap.edges} an={paths.trap as Residual} title="A correction that clears the same alarms but flips the qubit" />}
        <MiniLattice inst={inst} ui={ui} hidden={hidden} chosen={chosen} an={mine} title="Your correction" />
      </div>
      <p className="muted small">Both reference corrections clear exactly the same syndrome; the stabilizers cannot tell them apart. They differ by a logical operator, which is why decoding asks for the most likely class of errors, not just any correction that silences the alarms.</p>
    </div>
  );
}
