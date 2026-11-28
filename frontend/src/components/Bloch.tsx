// Bloch sphere (oblique SVG projection). It shows what a measurement really tells you: one component of the Bloch vector along the measured
// axis, with its statistical uncertainty, next to the ideal state. It never draws components that were not measured.

export interface BlochProps {
  ideal?: { x: number; y: number; z: number; label: string };
  measured?: { axis: "x" | "z"; value: number; sigma: number };
  size?: number;
  title: string;
}

export function BlochSphere({ ideal, measured, size = 220, title }: BlochProps) {
  const c = size / 2, r = size * 0.38;
  // oblique projection: x to the lower left, y to the right, z up
  const P = (x: number, y: number, z: number) => ({ px: c + r * (0.92 * y - 0.62 * x), py: c - r * (z - 0.42 * x) });
  const axis = (x: number, y: number, z: number) => P(x, y, z);
  const o = P(0, 0, 0);
  const arrow = (x: number, y: number, z: number, col: string, dash?: string) => {
    const p = P(x, y, z);
    return <g><line x1={o.px} y1={o.py} x2={p.px} y2={p.py} stroke={col} strokeWidth={3} strokeDasharray={dash} /><circle cx={p.px} cy={p.py} r={5} fill={col} /></g>;
  };
  const m = measured ? (measured.axis === "z" ? (v: number) => P(0, 0, v) : (v: number) => P(v, 0, 0)) : null;
  return (
    <figure className="bloch">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={title}>
        <circle cx={c} cy={c} r={r} fill="#0a0f28" stroke="#3A4488" strokeWidth={1.5} />
        <ellipse cx={c} cy={c} rx={r} ry={r * 0.3} fill="none" stroke="#3A4488" strokeDasharray="4 4" />
        {([["x", 1, 0, 0], ["y", 0, 1, 0], ["z", 0, 0, 1]] as const).map(([n, x, y, z]) => {
          const a = axis(x, y, z), b = axis(-x, -y, -z);
          return <g key={n}><line x1={b.px} y1={b.py} x2={a.px} y2={a.py} stroke="#232a58" /><text x={a.px + 4} y={a.py - 4} fontSize={11} fill="#B4BBDD">{n === "z" ? "|0⟩ (z)" : n === "x" ? "|+⟩ (x)" : "y"}</text></g>;
        })}
        {ideal && arrow(ideal.x, ideal.y, ideal.z, "#FFC857", "5 4")}
        {measured && m && (() => {
          const lo = m(Math.max(-1, measured.value - 2 * measured.sigma)), hi = m(Math.min(1, measured.value + 2 * measured.sigma)), pt = m(measured.value);
          return <g><line x1={lo.px} y1={lo.py} x2={hi.px} y2={hi.py} stroke="#FF2D95" strokeWidth={8} strokeOpacity={0.35} strokeLinecap="round" />
            <circle cx={pt.px} cy={pt.py} r={6} fill="#FF2D95" stroke="#0B1020" strokeWidth={2} /></g>;
        })()}
      </svg>
      <figcaption className="small muted">{ideal && <span>dashed yellow: ideal {ideal.label} · </span>}{measured && <span>pink: measured ⟨{measured.axis.toUpperCase()}⟩ = {measured.value.toFixed(3)} ± {(2 * measured.sigma).toFixed(3)} (2σ). One basis fixes one component only.</span>}</figcaption>
    </figure>
  );
}
