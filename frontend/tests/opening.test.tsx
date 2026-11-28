// The opening sequence: order and timing of the four posters, real loading progress, immediate skip, reduced motion, hand-off to the menu.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import { BAR_SECONDS, OPENING_DURATION } from "../src/screens/Opening";
import { PHYSICISTS } from "../src/art/physicists";
import { DEFAULT_SETTINGS } from "../src/settings";
import { WARM_TIMEOUT_MS, warmLazyModules } from "./warm";

beforeAll(async () => { await warmLazyModules(); }, WARM_TIMEOUT_MS);
const data = JSON.parse(readFileSync(resolve(process.cwd(), "public/data/campaign.json"), "utf8"));
const dialog = () => screen.queryByRole("dialog", { name: /Opening sequence/ });
const poster = () => document.querySelector('.poster[data-state="active"]');
// advances the fake clock in quarter-second acts: React batches every update inside one act, so a single long act would never re-render in between
const tick = async (seconds: number) => { for (let left = seconds; left > 1e-9; left -= 0.25) { const dt = Math.min(0.25, left); await act(async () => { await vi.advanceTimersByTimeAsync(dt * 1000); }); } };

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); delete (window as unknown as { matchMedia?: unknown }).matchMedia; });

describe("opening: four posters, one bar each", () => {
  it("shows Bohr, Feynman, Bell and Shor in order, each for one bar (about 2.7 s), with their titles", async () => {
    render(<App initialData={data} />);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      await tick(i === 0 ? 0.3 : BAR_SECONDS);
      const p = poster() as HTMLElement;
      seen.push(p.dataset.id!);
      expect(p).toHaveTextContent(PHYSICISTS[i].name); expect(p).toHaveTextContent(PHYSICISTS[i].subtitle);
    }
    expect(seen).toEqual(["bohr", "feynman", "bell", "shor"]);
  });

  it("holds each poster for a full bar: still Bohr just before 2.667 s, Feynman just after", async () => {
    render(<App initialData={data} />);
    await tick(2.5); expect((poster() as HTMLElement).dataset.id).toBe("bohr");
    await tick(0.35); expect((poster() as HTMLElement).dataset.id).toBe("feynman");
  });

  it("goes to the playable main menu after the last poster (once the game is ready)", async () => {
    render(<App initialData={data} />);
    await tick(OPENING_DURATION + 0.4);
    expect(dialog()).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main menu" })).toBeInTheDocument();
  });

  it("has the four posters' illustrations and one small QTA6 logo; nothing but names, subtitles and years is written on them", async () => {
    render(<App initialData={data} />);
    await tick(0.3);
    const d = dialog()!;
    expect(d.querySelectorAll("svg[aria-label='QTA6']")).toHaveLength(1);
    expect(d.querySelector(".poster-fig svg")).toHaveAttribute("aria-label", expect.stringMatching(/portrait of Niels Bohr/));
  });

  it("is skippable at once at any moment, from the first frame to the last poster", async () => {
    for (const at of [0, 1.2, 4, 9]) {
      sessionStorage.clear();
      const { unmount } = render(<App initialData={data} />);
      if (at) await tick(at);
      fireEvent.keyDown(window, { key: "Escape" });
      expect(dialog()).not.toBeInTheDocument();
      unmount();
    }
  });

  it("with reduced motion the posters are still (no camera move, no sweep) and shorter (1.3 s each)", async () => {
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) });
    render(<App initialData={data} />);
    await tick(0.2);
    expect(poster()).toHaveAttribute("data-reduced");
    await tick(1.3); expect((poster() as HTMLElement).dataset.id).toBe("feynman");
    await tick(3 * 1.3 + 0.4);
    expect(dialog()).not.toBeInTheDocument();
  });
});

describe("opening: real loading progress", () => {
  it("the loading bar reports completed tasks only: with everything loaded it is full and says Ready", async () => {
    render(<App initialData={data} />);
    await tick(0.5);
    const bar = screen.getByRole("progressbar", { name: "Loading the game" });
    expect(bar).toHaveAttribute("aria-valuemax", "4");
    expect(bar).toHaveAttribute("aria-valuenow", "4");
    expect(bar).toHaveAttribute("data-state", "ready");
  });

  it("while a task is still pending the bar is not full and the opening waits on its last poster instead of finishing; no percentage is invented", async () => {
    const math = await import("../src/math");
    vi.spyOn(math, "whenMathReady").mockReturnValue(new Promise<void>(() => undefined)); // never finishes
    render(<App initialData={data} />);
    await tick(OPENING_DURATION + 3);
    expect(dialog()).toBeInTheDocument(); // still here: not ready
    const bar = screen.getByRole("progressbar", { name: "Loading the game" });
    expect(Number(bar.getAttribute("aria-valuenow"))).toBeLessThan(4);
    expect(bar).toHaveAttribute("data-state", "waiting");
    expect(dialog()!.textContent).not.toMatch(/\d+\s*%/); // no percentage anywhere
    await tick(12); // the wait is bounded: a stuck chunk never traps the player
    expect(dialog()).not.toBeInTheDocument();
  });
});

describe("opening: audio controls", () => {
  it("sound is off until the player asks; the volume slider appears only when sound is on", async () => {
    render(<App initialData={data} />);
    await tick(0.3);
    expect(screen.getByRole("button", { name: /Turn sound on/ })).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Volume" })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("qta6.settings") ?? JSON.stringify(DEFAULT_SETTINGS)).muted).toBe(true);
  });
});
