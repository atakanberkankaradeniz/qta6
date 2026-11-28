import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fidelity, simulate, type C, type Gate } from "../src/circuitSim";
import { toGates } from "../src/components/CircuitPuzzle";

const data = JSON.parse(readFileSync(resolve(process.cwd(), "public/data/campaign.json"), "utf8"));

describe("Circuit Workshop simulator: conformance with qiskit.quantum_info.Statevector", () => {
  it("every exported random circuit has the same amplitudes as Qiskit", () => {
    expect(data.circuit_vectors.length).toBeGreaterThanOrEqual(30);
    for (const v of data.circuit_vectors) {
      const psi = simulate(v.gates as Gate[]);
      psi.forEach((a, i) => { expect(a[0]).toBeCloseTo(v.amplitudes[i][0], 12); expect(a[1]).toBeCloseTo(v.amplitudes[i][1], 12); });
    }
  });
  it("every reference solution reaches its target; a wrong order does not", () => {
    const a5 = data.missions.find((m: any) => m.id === "A5");
    for (const r of a5.reference.instances) {
      const inst = a5.ui.instances.find((i: any) => i.id === r.id);
      expect(fidelity(simulate(r.solution), inst.target as C[])).toBeGreaterThan(0.999);
    }
    const phi = a5.ui.instances[0].target as C[];
    expect(fidelity(simulate([["cx", 0, 1], ["h", 0]]), phi)).toBeLessThan(0.6); // CNOT before H does not entangle
  });
  it("the grid is read column by column; a CNOT occupies its whole column", () => {
    expect(toGates([[{ gate: "h" }, null], [{ gate: "cx", role: "control" }, { gate: "cx", role: "target" }], [null, { gate: "x" }], [null, null]])).toEqual([["h", 0], ["cx", 0, 1], ["x", 1]]);
    expect(toGates([[{ gate: "cx", role: "target" }, { gate: "cx", role: "control" }]])).toEqual([["cx", 1, 0]]);
  });
});
