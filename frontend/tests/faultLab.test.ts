import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { anticommute, conjugateSupport, traceFault } from "../src/faultLab";

const data = JSON.parse(readFileSync(resolve(process.cwd(), "public/data/campaign.json"), "utf8"));

describe("fault lab: cross-language conformance with the Python engine", () => {
  it("every exported single-fault vector propagates to the same Pauli, syndrome and classification", () => {
    expect(data.fault_vectors.length).toBeGreaterThan(100);
    for (const v of data.fault_vectors) {
      const m = data.missions.find((x: any) => x.id === v.mission);
      const o = m.outcomes[v.key];
      const nq = o.n_data + o.ancilla_qubits;
      const t = traceFault(o.gates, nq, o.ancillas, o.stabilizers, v.qubit, v.after, v.pauli);
      expect(t.final, JSON.stringify(v)).toBe(v.final);
      expect(t.syndrome, JSON.stringify(v)).toEqual(v.syndrome);
      expect(t.outcome, JSON.stringify(v)).toBe(v.outcome);
      // the backward view agrees with the forward one: a check fires iff the fault anticommutes with what it watches there
      for (const w of t.why) expect(w.fired, JSON.stringify(v)).toBe(anticommute(v.pauli, w.watches));
    }
  });

  it("textbook rules: H swaps X and Z, CZ copies X to a Z on the partner, S turns X into Y, T stops Clifford tracking of X", () => {
    const x = [1, 0], z = [0, 0];
    conjugateSupport(x, z, "h", [0]); expect([x[0], z[0]]).toEqual([0, 1]);
    const x2 = [1, 0], z2 = [0, 0];
    conjugateSupport(x2, z2, "cz", [0, 1]); expect([x2, z2]).toEqual([[1, 0], [0, 1]]);
    const x3 = [1], z3 = [0];
    conjugateSupport(x3, z3, "s", [0]); expect([x3[0], z3[0]]).toEqual([1, 1]);
    expect(conjugateSupport([1], [0], "rz", [0])).toBe(false);
    expect(conjugateSupport([0], [1], "rz", [0])).toBe(true);
  });

  it("a T-doped circuit is reported as untracked, not guessed", () => {
    const t = traceFault([["h", 0], ["rz", 0], ["h", 0]], 1, [], [], 0, -1, "Z");
    expect(t.outcome).toBe("untracked");
    expect(t.stoppedAt).toBe(1);
  });
});
