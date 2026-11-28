import { useEffect, useMemo, useState } from "react";
import { safeStorage } from "../engine";
import { badges, levelFor, loadExtras, missionXp, parTime, performance, recordChallenge, starsFor, totalXp, type Badge } from "../progression";
import { useSettings } from "../settings";
import { useGame } from "../store";
import { Details } from "./common";

const SEEN_KEY = "qta6.badges.seen";

export function Stars({ n, label = true, big = false }: { n: number; label?: boolean; big?: boolean }) {
  return (
    <span className={`stars ${big ? "big" : ""}`} aria-label={label ? `${n} of 3 stars` : undefined} role={label ? "img" : undefined}>
      {[1, 2, 3].map((i) => <span key={i} className={i <= n ? "on" : "off"} aria-hidden="true" style={{ animationDelay: `${0.15 * i}s` }}>★</span>)}
    </span>
  );
}

/** Level, XP bar and badge count for the map header and the main menu. */
export function PlayerBar() {
  const { progress, data } = useGame();
  const extras = useMemo(() => loadExtras(), [progress]); // eslint-disable-line react-hooks/exhaustive-deps
  const xp = totalXp(progress, data, extras);
  const lv = levelFor(xp);
  const earned = badges(progress, data, extras).filter((b) => b.earned).length;
  return (
    <div className="player-bar" aria-label={`Level ${lv.level}, ${xp} Quantum XP, ${earned} badges`}>
      <span className="chip">Level {lv.level}</span>
      <span className="xp"><span className="meter" aria-hidden="true"><i style={{ width: `${(100 * (xp - lv.from)) / (lv.to - lv.from)}%` }} /></span><span className="small mono">{xp} XP</span></span>
      <span className="chip">🏅 {earned}</span>
    </div>
  );
}

export function BadgeShelf() {
  const { progress, data } = useGame();
  const list = badges(progress, data, loadExtras());
  return (
    <Details title={`Badges (${list.filter((b) => b.earned).length} / ${list.length})`}>
      <ul className="badges">{list.map((b) => <li key={b.id} className={b.earned ? "earned" : "locked"}><strong>{b.earned ? "🏅" : "○"} {b.name}</strong><br /><span className="small muted">{b.description}</span></li>)}</ul>
    </Details>
  );
}

/** End-of-mission summary: stars, three separate readings, XP, a new badge, and the challenge time when challenge mode is on. */
export function PerformanceSummary({ success }: { success: boolean }) {
  const { mission, last, history, hintsUsed, attemptStartedAt, progress, data, mode } = useGame();
  const { settings } = useSettings();
  const [fresh, setFresh] = useState<Badge[]>([]);
  const [challenge, setChallenge] = useState<{ s: number; par: number; best: boolean } | null>(null);
  useEffect(() => {
    if (!mission || mode === "demo") return;
    if (settings.challenge && success && attemptStartedAt) {
      const s = Math.max(1, Math.round((Date.now() - attemptStartedAt) / 1000));
      setChallenge({ s, par: parTime(mission.difficulty), best: recordChallenge(mission.id, s) });
    }
    const earned = badges(progress, data, loadExtras()).filter((b) => b.earned);
    try {
      const store = safeStorage();
      const seen: string[] = JSON.parse(store?.getItem(SEEN_KEY) ?? "[]");
      const now = earned.filter((b) => !seen.includes(b.id));
      if (now.length) { setFresh(now); store?.setItem(SEEN_KEY, JSON.stringify([...seen, ...now.map((b) => b.id)])); }
    } catch { /* no storage: no badge toast */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per result screen
  if (!mission || !last) return null;
  const p = performance(last, history.length, hintsUsed);
  const bar = (label: string, v: number, hint: string) => (
    <div className="perf-row" title={hint}><span>{label}</span><span className="meter" aria-hidden="true"><i style={{ width: `${Math.round(100 * v)}%` }} /></span><span className="mono small">{Math.round(100 * v)} %</span></div>
  );
  return (
    <section className={`perf ${success ? "win" : "miss"}`} aria-label="Performance summary">
      <div className="row"><Stars n={p.stars} big /><span className="small">{success ? `+${missionXp(mission.difficulty, Math.max(1, p.stars))} Quantum XP for this result` : "No stars for a missed goal: the readings below show what to improve."}</span></div>
      {bar("Scientific accuracy", p.accuracy, "Share of the mission's goals this attempt met.")}
      {bar("Resource efficiency", p.efficiency, "This plan's quality against the best passing plan; 0 when a goal is missed.")}
      {bar("Problem solving", p.problemSolving, "Fewer runs and hints for the same result score higher. Exploring is fine: it never changes the science.")}
      <p className="small muted">★ goal met · ★★ efficiency at least 80 % of the best passing plan · ★★★ the best passing plan. Stars and XP are game rewards; the scientific result is the same either way.</p>
      {challenge && <p className={challenge.s <= challenge.par ? "ok" : "small"}>Challenge mode: {challenge.s} s (par {challenge.par} s){challenge.s <= challenge.par ? " — under par" : ""}{challenge.best ? " · personal best" : ""}.</p>}
      {fresh.length > 0 && <div className="badge-toast" role="status">🏅 New badge{fresh.length > 1 ? "s" : ""}: {fresh.map((b) => b.name).join(", ")}</div>}
    </section>
  );
}

/** HUD gauge: how much of the mission's goals the processor meets after the last run (standby before any run). */
export function ProcessorHealth() {
  const { last, mission } = useGame();
  if (!mission) return null;
  const g = last?.goals as { met: number; total: number } | undefined;
  const v = last ? (g ? g.met / Math.max(1, g.total) : last.success ? 1 : 0) : null;
  const tone = v === null ? "standby" : v >= 1 ? "ok" : v >= 0.5 ? "warn" : "bad";
  return (
    <div className={`res-item health ${tone}`} aria-label={v === null ? "Processor health: standby, no run yet" : `Processor health: ${Math.round(100 * v)} % of the goals met by the last run`}>
      <span className="rl">Processor health</span>
      <span className="rv">{v === null ? "standby" : `${Math.round(100 * v)} %`}</span>
      <span className="meter" aria-hidden="true"><i style={{ width: `${v === null ? 0 : Math.round(100 * v)}%` }} /></span>
    </div>
  );
}

/** Challenge mode timer in the HUD (only when the player enabled it in Settings). */
export function ChallengeTimer() {
  const { attemptStartedAt, mission, state } = useGame();
  const { settings } = useSettings();
  const [, tick] = useState(0);
  const running = settings.challenge && !!attemptStartedAt && (state === "strategy_configuration" || state === "scientific_analysis");
  useEffect(() => { if (!running) return; const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, [running]);
  if (!settings.challenge || !attemptStartedAt || !mission) return null;
  const s = Math.round((Date.now() - attemptStartedAt) / 1000), par = parTime(mission.difficulty);
  return <span className={`chip ${s > par ? "" : "hot"}`} aria-label={`Challenge timer ${s} seconds, par ${par}`}>⏱ {s} s / par {par} s</span>;
}

