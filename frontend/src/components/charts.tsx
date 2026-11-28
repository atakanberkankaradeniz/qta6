import type { ReactNode } from "react";

export interface BarRow { label: ReactNode; value: number | null | undefined; text?: string; tone?: "base" | "mine" | "good" | "bad" | "uncertain"; note?: string }
const TONE: Record<string, string> = { base: "#8A91B8", mine: "#FF2D95", good: "#3DE0A5", bad: "#FF6B8B", uncertain: "#C9B1FF" };

/** Horizontal bar list. Every bar prints its value; the axis range is stated, so a truncated axis is never silent. */
export function BarList({ rows, lo = 0, hi = 1, caption, fmt = (x: number) => x.toFixed(3) }: { rows: BarRow[]; lo?: number; hi?: number; caption?: string; fmt?: (x: number) => string }) {
  return (
    <div className="bars" role="list" aria-label={caption}>
      {rows.map((r, i) => {
        const v = r.value;
        const w = v === null || v === undefined || Number.isNaN(v) ? 0 : Math.max(0, Math.min(100, ((v - lo) / (hi - lo || 1)) * 100));
        return (
          <div className="b" role="listitem" key={i} title={r.note}>
            <span>{r.label}</span>
            <span className="track" aria-hidden="true"><span className="fill" style={{ width: `${w}%`, background: r.tone === "uncertain" ? `repeating-linear-gradient(45deg,${TONE.uncertain},${TONE.uncertain} 6px,#7a5fd0 6px,#7a5fd0 12px)` : TONE[r.tone ?? "base"] }} /></span>
            <span className="mono">{r.text ?? (v === null || v === undefined ? "n/a" : fmt(v))}</span>
          </div>
        );
      })}
      {caption && <p className="muted small" style={{ margin: 0 }}>{caption}</p>}
    </div>
  );
}

/** Small scatter chart with an always-available table alternative rendered by the caller. */
export interface Pt { id: string; x: number; y: number; tone: "mine" | "good" | "bad" | "base"; label?: string; ring?: boolean }
export function Scatter({ pts, xLabel, yLabel, ariaLabel, w = 420, h = 260 }: { pts: Pt[]; xLabel: string; yLabel: string; ariaLabel: string; w?: number; h?: number }) {
  const L = 54, B = 38, T = 14, R = 16;
  if (!pts.length) return <p className="muted small">Run a configuration to place it on the chart.</p>;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (x1 - x0 < 1e-9) { x0 -= 1; x1 += 1; } if (y1 - y0 < 1e-9) { y0 -= 0.01; y1 += 0.01; }
  const px = (x: number) => L + ((x - x0) / (x1 - x0)) * (w - L - R), py = (y: number) => T + (1 - (y - y0) / (y1 - y0)) * (h - T - B);
  const ticks = (a: number, b: number) => [0, 0.5, 1].map((f) => a + f * (b - a));
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} role="img" aria-label={ariaLabel}>
      <rect x={L} y={T} width={w - L - R} height={h - T - B} fill="#0a0f28" stroke="#2B3366" />
      {ticks(x0, x1).map((t) => <g key={`x${t}`}><line x1={px(t)} x2={px(t)} y1={T} y2={h - B} stroke="#232a58" /><text x={px(t)} y={h - B + 14} fontSize={10} fill="#B4BBDD" textAnchor="middle">{t.toFixed(1)}</text></g>)}
      {ticks(y0, y1).map((t) => <g key={`y${t}`}><line y1={py(t)} y2={py(t)} x1={L} x2={w - R} stroke="#232a58" /><text y={py(t) + 3} x={L - 6} fontSize={10} fill="#B4BBDD" textAnchor="end">{t.toFixed(3)}</text></g>)}
      <text x={(L + w - R) / 2} y={h - 4} textAnchor="middle" fontSize={11} fill="#F1F5F9">{xLabel}</text>
      <text x={12} y={(T + h - B) / 2} fontSize={11} fill="#F1F5F9" textAnchor="middle" transform={`rotate(-90 12 ${(T + h - B) / 2})`}>{yLabel}</text>
      {pts.map((p) => {
        const c = { mine: "#FF2D95", good: "#3DE0A5", bad: "#FF6B8B", base: "#8A91B8" }[p.tone];
        return (
          <g key={p.id}>
            {p.tone === "good" ? <polygon points={`${px(p.x)},${py(p.y) - 8} ${px(p.x) + 8},${py(p.y)} ${px(p.x)},${py(p.y) + 8} ${px(p.x) - 8},${py(p.y)}`} fill={c} /> : p.tone === "bad" ? <rect x={px(p.x) - 6} y={py(p.y) - 6} width={12} height={12} fill={c} /> : <circle cx={px(p.x)} cy={py(p.y)} r={6} fill={c} />}
            {p.ring && <circle cx={px(p.x)} cy={py(p.y)} r={11} fill="none" stroke="#00E5FF" strokeWidth={2} />}
            <title>{p.label ?? p.id}</title>
          </g>
        );
      })}
    </svg>
  );
}

/** Multi-series line chart (fixed series colour order, legend, optional log axes and a target line). A data table is always rendered below it. */
export const SERIES_COLORS = ["#00E5FF", "#FF2D95", "#FFC857", "#3DE0A5", "#C9B1FF", "#FF8A45"];
export interface Series { name: string; pts: [number, number][]; band?: [number, number, number][] }
export function LineChart({ series, xLabel, yLabel, logY = false, logX = false, threshold, highlight, w = 460, h = 280, fmtY }:
  { series: Series[]; xLabel: string; yLabel: string; logY?: boolean; logX?: boolean; threshold?: { y: number; label: string }; highlight?: number; w?: number; h?: number; fmtY?: (y: number) => string }) {
  const L = 62, B = 40, T = 14, R = 14;
  const all = series.flatMap((s) => [...s.pts, ...(s.band ?? []).flatMap(([x, lo, hi]) => [[x, lo], [x, hi]] as [number, number][])])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && (!logY || y > 0) && (!logX || x > 0));
  if (!all.length) return <p className="muted small">No data to plot.</p>;
  const tx = (x: number) => (logX ? Math.log10(x) : x), ty = (y: number) => (logY ? Math.log10(Math.max(y, 1e-12)) : y);
  const xsT = all.map(([x]) => tx(x)), ysT = [...all.map(([, y]) => ty(y)), ...(threshold ? [ty(threshold.y)] : [])];
  let x0 = Math.min(...xsT), x1 = Math.max(...xsT), y0 = Math.min(...ysT), y1 = Math.max(...ysT);
  if (x1 - x0 < 1e-12) { x0 -= 1; x1 += 1; }
  if (y1 - y0 < 1e-12) { y0 -= 0.5; y1 += 0.5; }
  if (!logY) { y0 = Math.min(0, y0); y1 += 0.05 * (y1 - y0); } else { y0 -= 0.1; y1 += 0.1; }
  const sx = (t: number) => L + ((t - x0) / (x1 - x0)) * (w - L - R), sy = (t: number) => T + (1 - (t - y0) / (y1 - y0)) * (h - T - B);
  const px = (x: number) => sx(tx(x)), py = (y: number) => sy(ty(y));
  // log axes: 1, 2 and 5 times each power of ten inside the range (so a narrow range still gets labelled ticks)
  const ticksT = (a: number, b: number, log: boolean) => (log
    ? Array.from({ length: Math.floor(b) - Math.floor(a) + 1 }, (_, i) => Math.floor(a) + i).flatMap((e) => [1, 2, 5].map((m) => e + Math.log10(m))).filter((t) => t >= a - 1e-9 && t <= b + 1e-9)
    : [0, 0.25, 0.5, 0.75, 1].map((f) => a + f * (b - a)));
  const logLabel = (t: number) => { const v = 10 ** t; return v >= 1000 ? `${Math.round(v / 1000)}k` : v >= 1 ? String(Math.round(v)) : v.toExponential(0).replace("e-", "e−"); };
  const fx = (t: number) => (logX ? logLabel(t) : Math.abs(t) >= 1000 ? `${Math.round(t / 100) / 10}k` : String(Math.round(t * 100) / 100));
  const fy = fmtY ?? ((y: number) => (Math.abs(y) < 1e-3 && y !== 0 ? y.toExponential(0) : y.toPrecision(2)));
  return (
    <div className="linechart">
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} role="img" aria-label={`${yLabel} against ${xLabel} for ${series.map((s) => s.name).join(", ")}. The data table below lists every point.`}>
        <rect x={L} y={T} width={w - L - R} height={h - T - B} fill="#0a0f28" stroke="#2B3366" />
        {ticksT(x0, x1, logX).map((t) => <g key={`x${t}`}><line x1={sx(t)} x2={sx(t)} y1={T} y2={h - B} stroke="#1c2350" /><text x={sx(t)} y={h - B + 14} fontSize={10} fill="#B4BBDD" textAnchor="middle">{fx(t)}</text></g>)}
        {ticksT(y0, y1, logY).map((t) => <g key={`y${t}`}><line y1={sy(t)} y2={sy(t)} x1={L} x2={w - R} stroke="#1c2350" /><text y={sy(t) + 3} x={L - 6} fontSize={10} fill="#B4BBDD" textAnchor="end">{logY ? logLabel(t) : fy(t)}</text></g>)}
        <text x={(L + w - R) / 2} y={h - 6} textAnchor="middle" fontSize={11} fill="#F1F5F9">{xLabel}{logX ? " (log scale)" : ""}</text>
        <text x={12} y={(T + h - B) / 2} fontSize={11} fill="#F1F5F9" textAnchor="middle" transform={`rotate(-90 12 ${(T + h - B) / 2})`}>{yLabel}{logY ? " (log)" : ""}</text>
        {threshold && <g><line x1={L} x2={w - R} y1={py(threshold.y)} y2={py(threshold.y)} stroke="#FF8A45" strokeDasharray="6 4" strokeWidth={1.5} /><text x={w - R - 4} y={py(threshold.y) - 4} fontSize={10} fill="#FF8A45" textAnchor="end">{threshold.label}</text></g>}
        {highlight !== undefined && Number.isFinite(highlight) && <line x1={px(highlight)} x2={px(highlight)} y1={T} y2={h - B} stroke="#F1F5F9" strokeOpacity={0.35} strokeWidth={6} />}
        {series.map((s, i) => {
          const c = SERIES_COLORS[i % SERIES_COLORS.length];
          const pts = s.pts.filter(([x, y]) => (!logY || y > 0) && (!logX || x > 0));
          return (
            <g key={s.name}>
              {s.band?.filter(([, lo]) => !logY || lo > 0).map(([x, lo, hi]) => <line key={`b${x}`} x1={px(x)} x2={px(x)} y1={py(lo)} y2={py(hi)} stroke={c} strokeWidth={6} strokeOpacity={0.3} strokeLinecap="round" />)}
              <polyline points={pts.map(([x, y]) => `${px(x)},${py(y)}`).join(" ")} fill="none" stroke={c} strokeWidth={2} />
              {pts.length <= 40 && pts.map(([x, y]) => <circle key={x} cx={px(x)} cy={py(y)} r={4} fill={c} stroke="#0a0f28" strokeWidth={2}><title>{`${s.name}: ${xLabel} ${x}, ${yLabel} ${y.toPrecision(4)}`}</title></circle>)}
            </g>
          );
        })}
      </svg>
      <div className="legend" aria-hidden="true">{series.map((s, i) => <span key={s.name}><i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />{s.name}</span>)}</div>
      <details className="chart-table"><summary>Data table</summary>
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Chart data (scrollable)"><table className="tbl"><thead><tr><th>series</th><th>{xLabel}</th><th>{yLabel}</th>{series.some((s) => s.band) && <th>95% interval</th>}</tr></thead>
          <tbody>{series.flatMap((s) => s.pts.filter((_, k) => s.pts.length <= 40 || k % Math.ceil(s.pts.length / 20) === 0 || k === s.pts.length - 1).map(([x, y]) => {
            const b = s.band?.find(([bx]) => bx === x);
            return <tr key={`${s.name}${x}`}><td>{s.name}</td><td className="mono">{x}</td><td className="mono">{y.toPrecision(4)}</td>{series.some((q) => q.band) && <td className="mono">{b ? `[${b[1].toPrecision(3)}, ${b[2].toPrecision(3)}]` : ""}</td>}</tr>;
          }))}</tbody></table></div>
      </details>
    </div>
  );
}
