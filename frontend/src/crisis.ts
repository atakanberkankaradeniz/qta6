// Crisis management rules. Mirrors qta6.game.crisis exactly (conformance-tested against the exported `vectors` of data/crisis.json);
// every number comes from the engine's precomputed results, the browser only adds up the shared pools.
import { creditCost, type Json } from "./engine";

export interface CrisisPlan { calibrate: boolean; sentinels: number; mitigation: string; distance: number }
export interface CrisisState { round: number; calibrated: number; credits: number; operational: number }
export interface CrisisResult {
  round: number; calibrated_round: number; operational: Record<"neon_labs" | "sunset_bay" | "quantum_core", boolean>; n_operational: number;
  credits: number; units: Record<string, number>; ran_out_of_shots: boolean;
  true: { fidelity: number; acceptance: number; raw_shots: number; mse_ratio: number; p_logical: number; p_logical_upper: number };
}

export const qubitsOf = (d: number) => 2 * d * d - 1;
export const startCrisis = (data: Json): CrisisState => ({ round: 0, calibrated: 0, credits: Number(data.credits), operational: 0 });

/** What the player plans with: the engine results as of the last calibration. */
export function crisisEstimates(data: Json, calRound: number, plan: CrisisPlan) {
  const rd = data.rounds[calRound];
  return { detection: rd.detection[String(plan.sentinels)], mitigation: data.mitigation[`${calRound}|${calRound}|${plan.mitigation}`], memory: rd.memory[String(plan.distance)] };
}

export function roundUnits(data: Json, plan: CrisisPlan, detShots: number, det: Json): Record<string, number> {
  const mShots = Number(plan.mitigation.split("|")[1]);
  return { ancilla_qubits: plan.sentinels, extra_two_qubit_gates: det.extra_two_qubit_gates, shots: (plan.calibrate ? data.calibration.shots : 0) + mShots + detShots,
           qubit_rounds: qubitsOf(plan.distance) * plan.distance, calibration_refresh: plan.calibrate ? 1 : 0 };
}

/** Credits reserved for the worst case (the detection run may use every shot left in the pool). */
export function reservedCredits(data: Json, st: CrisisState, plan: CrisisPlan): number {
  const est = crisisEstimates(data, plan.calibrate ? st.round : st.calibrated, plan);
  const left = data.pools.shots - (plan.calibrate ? data.calibration.shots : 0) - est.mitigation.shots;
  return creditCost(roundUnits(data, plan, left, est.detection));
}

export function checkCrisisPlan(data: Json, st: CrisisState, plan: CrisisPlan): string | null {
  const pools = data.pools;
  const est = crisisEstimates(data, plan.calibrate ? st.round : st.calibrated, plan);
  const q = plan.sentinels + qubitsOf(plan.distance);
  if (q > pools.qubits) return `needs ${q} qubits, the pool has ${pools.qubits}`;
  const shots = (plan.calibrate ? data.calibration.shots : 0) + est.mitigation.shots + est.detection.raw_shots;
  if (shots > pools.shots) return `needs about ${shots} shots (estimate), the pool has ${pools.shots}`;
  const c = reservedCredits(data, st, plan);
  if (c > st.credits + 1e-9) return `may cost up to ${c.toFixed(1)} credits, ${st.credits.toFixed(1)} left`;
  return null;
}

export function playCrisisRound(data: Json, st: CrisisState, plan: CrisisPlan): { state: CrisisState; result: CrisisResult } {
  const why = checkCrisisPlan(data, st, plan);
  if (why) throw new Error(why);
  const r = st.round, cal = plan.calibrate ? r : st.calibrated;
  const rd = data.rounds[r], tgt = data.targets;
  const det = rd.detection[String(plan.sentinels)], mit = data.mitigation[`${r}|${cal}|${plan.mitigation}`], mem = rd.memory[String(plan.distance)];
  const left = data.pools.shots - (plan.calibrate ? data.calibration.shots : 0) - mit.shots;
  const detShots = Math.min(det.raw_shots, Math.max(0, left));
  const enough = det.raw_shots <= left;
  const operational = {
    neon_labs: enough && det.fidelity >= tgt.fidelity && det.acceptance >= tgt.acceptance,
    sunset_bay: mit.mse_ratio <= tgt.mse_ratio,
    quantum_core: mem.wilson95[1] <= tgt.p_logical,
  };
  const units = roundUnits(data, plan, detShots, det);
  const credits = creditCost(units);
  const n = Object.values(operational).filter(Boolean).length;
  const result: CrisisResult = { round: r, calibrated_round: cal, operational, n_operational: n, credits: Math.round(credits * 1e6) / 1e6, units, ran_out_of_shots: !enough,
    true: { fidelity: det.fidelity, acceptance: det.acceptance, raw_shots: det.raw_shots, mse_ratio: mit.mse_ratio, p_logical: mem.p_logical, p_logical_upper: mem.wilson95[1] } };
  return { state: { round: r + 1, calibrated: cal, credits: Math.round((st.credits - credits) * 1e6) / 1e6, operational: st.operational + n }, result };
}
