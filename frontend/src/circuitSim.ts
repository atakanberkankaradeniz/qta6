// Exact two-qubit statevector simulation for the Circuit Workshop puzzle. Direct gate matrices on complex amplitudes, Qiskit's qubit order
// (amplitude index = q0 + 2 q1). Conformance-tested against qiskit.quantum_info.Statevector through the exported `circuit_vectors`.

export type C = [number, number];
export type Gate = ["h" | "x" | "z" | "s", number] | ["cx", number, number];

const R = Math.SQRT1_2;
const ONE: Record<string, [C, C, C, C]> = { // [[a, b], [c, d]] acting on (|0>, |1>) of one qubit
  h: [[R, 0], [R, 0], [R, 0], [-R, 0]],
  x: [[0, 0], [1, 0], [1, 0], [0, 0]],
  z: [[1, 0], [0, 0], [0, 0], [-1, 0]],
  s: [[1, 0], [0, 0], [0, 0], [0, 1]],
};
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];

export function simulate(gates: Gate[], n = 2): C[] {
  let psi: C[] = Array.from({ length: 1 << n }, (_, i) => (i === 0 ? [1, 0] : [0, 0]));
  for (const g of gates) {
    if (g[0] === "cx") {
      const [, c, t] = g;
      const out = psi.map((a) => [...a] as C);
      for (let i = 0; i < psi.length; i++) if ((i >> c) & 1) out[i ^ (1 << t)] = psi[i];
      psi = out;
    } else {
      const [name, q] = g;
      const [a, b, c2, d] = ONE[name];
      const out = psi.map((x) => [...x] as C);
      for (let i = 0; i < psi.length; i++) {
        if ((i >> q) & 1) continue;
        const j = i | (1 << q);
        out[i] = add(mul(a, psi[i]), mul(b, psi[j]));
        out[j] = add(mul(c2, psi[i]), mul(d, psi[j]));
      }
      psi = out;
    }
  }
  return psi;
}

export const probabilities = (psi: C[]) => psi.map(([r, i]) => r * r + i * i);

/** |<target|psi>|^2 */
export function fidelity(psi: C[], target: C[]): number {
  let re = 0, im = 0;
  for (let k = 0; k < psi.length; k++) { re += target[k][0] * psi[k][0] + target[k][1] * psi[k][1]; im += target[k][0] * psi[k][1] - target[k][1] * psi[k][0]; }
  return re * re + im * im;
}
