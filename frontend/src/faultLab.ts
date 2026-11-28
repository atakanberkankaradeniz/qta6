// Single-fault Pauli tracking through a Clifford circuit, for the detection "fault lab".
// The browser only follows the SUPPORT of a Pauli (which wires carry X, Z or Y; signs are irrelevant for which checks fire and whether
// the ideal state is disturbed). Every rule is a textbook Clifford conjugation; the results are conformance-tested against the Python
// engine (qta6.detection.pauli.propagate_error + qta6.detection.faults.classify_clifford) through the exported `fault_vectors`.

export type PauliChar = "I" | "X" | "Y" | "Z";
export type FaultOutcome = "detected" | "undetected_harmless" | "undetected_damaging" | "untracked";

export interface TraceStep { gate: number; name: string; qubits: number[]; before: string; after: string; note: string }
export interface CheckWhy { ancilla: number; watches: PauliChar; fired: boolean }
export interface FaultTrace {
  qubit: number; after: number; pauli: PauliChar;
  steps: TraceStep[];
  final: string;                         // propagated Pauli, character i = qubit i
  syndrome: number[];                    // one bit per ancilla (1 = its Z-basis readout flips)
  outcome: FaultOutcome;
  stoppedAt: number | null;              // gate index of a T gate that turned the error into a non-Pauli
  why: CheckWhy[];                       // how each check sees the fault qubit at the injection point
  anticommutesWith: string[];            // stabilizers of the ideal state the data part anticommutes with (damaging if any)
}

const ch = (x: number, z: number): PauliChar => (x ? (z ? "Y" : "X") : z ? "Z" : "I");
const label = (x: number[], z: number[]) => x.map((xi, i) => ch(xi, z[i])).join("");
const parse = (s: string): { x: number[]; z: number[] } => ({ x: [...s].map((c) => (c === "X" || c === "Y" ? 1 : 0)), z: [...s].map((c) => (c === "Z" || c === "Y" ? 1 : 0)) });

/** Conjugate the support (x, z) by one gate, in place. Returns false for a non-Clifford action (T on an X or Y component). The same support map
 *  holds for every gate and its inverse, so this also serves backward propagation. */
export function conjugateSupport(x: number[], z: number[], name: string, qs: number[]): boolean {
  const [a, b] = qs;
  switch (name) {
    case "id": case "x": case "y": case "z": case "barrier": return true;
    case "h": [x[a], z[a]] = [z[a], x[a]]; return true;
    case "s": case "sdg": z[a] ^= x[a]; return true;                 // X -> Y, Z -> Z
    case "sx": case "sxdg": x[a] ^= z[a]; return true;               // Z -> Y, X -> X
    case "cx": x[b] ^= x[a]; z[a] ^= z[b]; return true;              // X on control copies to target, Z on target copies to control
    case "cz": { const xa = x[a], xb = x[b]; z[b] ^= xa; z[a] ^= xb; return true; } // an X on one side adds a Z on the other
    case "swap": [x[a], x[b]] = [x[b], x[a]]; [z[a], z[b]] = [z[b], z[a]]; return true;
    case "rz": case "t": case "tdg": return !x[a];                     // T commutes with Z; X or Y becomes a superposition of Paulis
    default: throw new Error(`gate '${name}' is not supported by the fault lab`);
  }
}

const NAMES: Record<string, string> = { h: "H", s: "S", sdg: "S†", sx: "√X", sxdg: "√X†", cx: "CNOT", cz: "CZ", swap: "SWAP", rz: "T" };

function note(name: string, qs: number[], before: string, after: string): string {
  const q = (i: number) => `q${i}`;
  const [a, b] = qs;
  switch (name) {
    case "h": return `${NAMES.h} on ${q(a)} swaps X and Z: ${before[a]} → ${after[a]}.`;
    case "s": case "sdg": return `${NAMES[name]} on ${q(a)} turns an X into a Y (a Z is unchanged): ${before[a]} → ${after[a]}.`;
    case "sx": case "sxdg": return `${NAMES[name]} on ${q(a)} turns a Z into a Y (an X is unchanged): ${before[a]} → ${after[a]}.`;
    case "cz": return `CZ between ${q(a)} and ${q(b)}: an X (or Y) on one wire adds a Z to the other. ${q(a)}: ${before[a]} → ${after[a]}, ${q(b)}: ${before[b]} → ${after[b]}.`;
    case "cx": return `CNOT ${q(a)}→${q(b)}: X on the control spreads to the target, Z on the target spreads to the control. ${q(a)}: ${before[a]} → ${after[a]}, ${q(b)}: ${before[b]} → ${after[b]}.`;
    case "swap": return `SWAP exchanges ${q(a)} and ${q(b)}.`;
    default: return `${name} on ${qs.map(q).join(", ")}: ${before} → ${after}.`;
  }
}

/** Follow one Pauli error placed on `qubit` after gate `after` (-1 = the input wire) to the end of the circuit. */
export function traceFault(gates: (string | number)[][], nq: number, ancillas: number[], stabilizers: string[] | null,
                           qubit: number, after: number, pauli: PauliChar): FaultTrace {
  const x = new Array(nq).fill(0), z = new Array(nq).fill(0);
  x[qubit] = pauli === "X" || pauli === "Y" ? 1 : 0;
  z[qubit] = pauli === "Z" || pauli === "Y" ? 1 : 0;
  const steps: TraceStep[] = [];
  let stoppedAt: number | null = null;
  for (let g = after + 1; g < gates.length; g++) {
    const [name, ...rest] = gates[g] as [string, ...number[]];
    const before = label(x, z);
    if (!conjugateSupport(x, z, name, rest)) { stoppedAt = g; break; }
    const now = label(x, z);
    if (now !== before) steps.push({ gate: g, name, qubits: rest, before, after: now, note: note(name, rest, before, now) });
  }
  const final = label(x, z);
  const syndrome = ancillas.map((a) => x[a]);
  // how each check sees the fault: propagate the ancilla's final Z readout BACKWARD to the injection point
  const why: CheckWhy[] = ancillas.map((a) => {
    const bx = new Array(nq).fill(0), bz = new Array(nq).fill(0);
    bz[a] = 1;
    for (let g = gates.length - 1; g > after; g--) {
      const [name, ...rest] = gates[g] as [string, ...number[]];
      if (!conjugateSupport(bx, bz, name, rest)) break;
    }
    const watches = ch(bx[qubit], bz[qubit]);
    const fired = stoppedAt === null && !!x[a];
    return { ancilla: a, watches, fired };
  });
  const nData = Math.min(...ancillas, nq);
  const anticommutesWith = (stabilizers ?? []).filter((s) => {
    const p = parse(s);
    let k = 0;
    for (let i = 0; i < nData; i++) k += (x[i] & p.z[i]) ^ (z[i] & p.x[i]);
    return k % 2 === 1;
  });
  const outcome: FaultOutcome = stoppedAt !== null ? "untracked" : syndrome.some(Boolean) ? "detected"
    : stabilizers === null ? "untracked" // non-Clifford payload: no stabilizer description of the ideal state
      : anticommutesWith.length ? "undetected_damaging" : "undetected_harmless";
  return { qubit, after, pauli, steps, final, syndrome, outcome, stoppedAt, why, anticommutesWith };
}

/** Do two single-qubit Paulis anticommute? */
export const anticommute = (a: PauliChar, b: PauliChar) => a !== "I" && b !== "I" && a !== b;
