import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Icon, Logo } from "../art";
import { PHYSICISTS, PhysicistBackdrop, PhysicistPortrait, type Physicist } from "../art/physicists";
import { whenMathReady } from "../math";
import { useSettings } from "../settings";
import { useGame } from "../store";
import { preloadScreens } from "./lazy";

/** The one opening sequence: four illustrated posters of the physicists whose ideas the game is built on, one bar of the soundtrack each
 *  (90 BPM: 2.67 s), then the main menu. It starts at once (no click wall), is silent until the player turns sound on, and can be skipped at any
 *  moment (button, Escape/Enter/Space/any letter key, tap or click). Reduced motion shows four still posters of 1.3 s each, without camera moves. */
export const OPENING_BPM = 90;
export const BAR_SECONDS = (60 / OPENING_BPM) * 4;
export const OPENING_SCENES = PHYSICISTS.map((p, i) => ({ id: p.id, from: i * BAR_SECONDS, to: (i + 1) * BAR_SECONDS }));
export const OPENING_DURATION = OPENING_SCENES.length * BAR_SECONDS;
export const REDUCED_CARD_S = 1.3;
const FINAL_WAIT_S = 12; // at most this long on the last poster if the game is still loading; the indicator then keeps showing the real state
const FADE_S = 0.6;
const NON_SKIP_KEYS = new Set(["Tab", "Shift", "Control", "Alt", "Meta", "CapsLock"]); // Tab must stay free to reach the buttons

/** Real loading progress: the four things the game needs before the menu is fully ready, each reported when it has actually finished.
 *  Nothing here is a timer or an estimate; the bar moves only when one of them completes. */
export function useLoadProgress(): { done: number; total: number; ready: boolean } {
  const { data } = useGame();
  const [fonts, setFonts] = useState(() => typeof document === "undefined" || !(document as unknown as { fonts?: unknown }).fonts);
  const [screens, setScreens] = useState(false);
  const [math, setMath] = useState(false);
  useEffect(() => {
    let live = true;
    const f = (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts;
    if (f) void f.ready.then(() => live && setFonts(true), () => live && setFonts(true));
    const w = window as unknown as { requestIdleCallback?: (fn: () => void) => number };
    const start = () => {
      void preloadScreens().then(() => live && setScreens(true), () => live && setScreens(true)); // a failed chunk must not block the menu: it loads on demand
      void whenMathReady().then(() => live && setMath(true));
    };
    if (w.requestIdleCallback) w.requestIdleCallback(start); else window.setTimeout(start, 60); // after the first poster has painted
    return () => { live = false; };
  }, []);
  const done = [data !== null, fonts, screens, math].filter(Boolean).length;
  return { done, total: 4, ready: done === 4 };
}

const Poster = memo(function Poster({ p, index, state, reduced }: { p: Physicist; index: number; state: "active" | "leaving"; reduced: boolean }) {
  return (
    <section className="poster" data-state={state} data-id={p.id} data-index={index} data-reduced={reduced ? "" : undefined} style={{ ["--accent" as string]: p.accent }} aria-label={`${p.name}: ${p.subtitle}`}>
      <div className="poster-bg"><PhysicistBackdrop id={p.id} /></div>
      <div className="poster-shade" />
      <div className="poster-fig"><PhysicistPortrait id={p.id} /></div>
      <div className="poster-title">
        <p className="pt-name">{p.name}</p>
        <p className="pt-sub">{p.subtitle}</p>
        <p className="pt-years">{p.years}</p>
      </div>
    </section>
  );
});

export function Opening({ onDone }: { onDone: () => void }) {
  const { reducedMotion, settings, update, unlockAudio, audio } = useSettings();
  const progress = useLoadProgress();
  const [t, setT] = useState(0);
  const [holding, setHolding] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const done = useRef(false);
  const elapsed = useRef(0);
  const readyRef = useRef(progress.ready);
  readyRef.current = progress.ready;
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;
  const finish = useCallback(() => { if (done.current) return; done.current = true; onDone(); }, [onDone]);

  /** Join the soundtrack at the bar line that matches the poster on screen, so that every bar change lands on a new physicist. */
  const joinMusic = useCallback(() => {
    const e = elapsed.current;
    if (reducedRef.current) { audio.setMusic("menu", { bar: 0, delay: 0.05 }); return; }
    if (e < 0.25) { audio.setMusic("menu", { bar: 0, delay: Math.max(0.1, 0.25 - e) }); return; }
    const next = Math.min(OPENING_SCENES.length, Math.floor(e / BAR_SECONDS) + 1); // 4 = the first bar of the loop
    audio.setMusic("menu", { bar: next, delay: Math.max(0.02, next * BAR_SECONDS - e) });
  }, [audio]);

  // Sound is opt-in: a browser only starts audio after a user gesture, so the opening never tries to autoplay. The button unlocks the engine
  // and joins the music at the next bar line; pressing it again mutes (the engine fades the master gain and stops the scheduler).
  const toggleSound = async () => {
    if (soundOn) { update({ muted: true }); setSoundOn(false); return; }
    update({ muted: false });
    const ok = await unlockAudio();
    audio.apply({ ...settings, muted: false });
    setSoundOn(ok);
    if (ok) joinMusic();
  };
  useEffect(() => { // replaying the opening with sound already on: the music starts with the first poster
    if (!settings.muted && audio.state === "running") { setSoundOn(true); joinMusic(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // clock: requestAnimationFrame, throttled to ~15 state updates/s; cancelled on unmount
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0, lastTick = -1;
    const total = reducedMotion ? REDUCED_CARD_S * OPENING_SCENES.length : OPENING_DURATION;
    const loop = () => {
      const s = Math.max(0, (performance.now() - t0) / 1000); // one clock for everything (the rAF timestamp can use another origin)
      elapsed.current = s;
      const tick = Math.floor(s * 15);
      if (tick !== lastTick) { lastTick = tick; setT(s); }
      if (s >= total) {
        if (readyRef.current || s >= total + FINAL_WAIT_S) { finish(); return; }
        setHolding(true);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion, finish]);

  // skip: Escape / Enter / Space / any letter key and any pointer press, except on the opening's own controls
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (!NON_SKIP_KEYS.has(e.key) && !(e.target as Element | null)?.closest?.("[data-opening-ui]")) finish(); };
    const onPtr = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.("[data-opening-ui]")) finish(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPtr);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onPtr); };
  }, [finish]);

  const n = OPENING_SCENES.length;
  const len = reducedMotion ? REDUCED_CARD_S : BAR_SECONDS;
  const index = Math.max(0, Math.min(n - 1, Math.floor(t / len)));
  const sinceStart = t - index * len;
  const showPrev = !reducedMotion && index > 0 && sinceStart < FADE_S;
  const cur = PHYSICISTS[index];
  return (
    <div className="opening" role="dialog" aria-modal="true" aria-label="Opening sequence — press any key or tap to skip" data-scene={cur.id} data-index={index} data-reduced={reducedMotion ? "" : undefined}>
      {showPrev && <Poster key={PHYSICISTS[index - 1].id} p={PHYSICISTS[index - 1]} index={index - 1} state="leaving" reduced={reducedMotion} />}
      <Poster key={cur.id} p={cur} index={index} state="active" reduced={reducedMotion} />
      <p className="sr-only" role="status">{cur.name}: {cur.subtitle}</p>
      <div className="opening-ui" data-opening-ui>
        <button className="ghost small" onClick={() => void toggleSound()} aria-pressed={soundOn} aria-label={soundOn ? "Mute sound" : "Turn sound on"}><Icon name={soundOn ? "volume" : "mute"} /> {soundOn ? "Mute" : "Turn sound on"}</button>
        {soundOn && <input className="opening-volume" type="range" min={0} max={1} step={0.05} value={settings.master} aria-label="Volume" onChange={(e) => update({ master: Number(e.target.value) })} />}
        <button className="ghost small" onClick={finish} aria-label="Skip opening"><Icon name="skip" /> Skip</button>
      </div>
      <div className="opening-foot">
        <Logo className="opening-logo" />
        <div className="loadbar" role="progressbar" aria-label="Loading the game" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} data-state={progress.ready ? "ready" : holding ? "waiting" : "loading"}>
          <i style={{ width: `${(100 * progress.done) / progress.total}%` }} />
        </div>
        <span className="loadtext" aria-hidden="true">{progress.ready ? "Ready" : "Loading"}</span>
      </div>
      <p className="opening-hint">Press any key or tap to skip</p>
    </div>
  );
}
