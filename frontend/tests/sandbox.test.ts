import { describe, expect, it } from "vitest";
import { toCsv, wilson } from "../src/screens/Sandbox";

describe("sandbox helpers", () => {
  it("Wilson interval matches the Python implementation's known values and never collapses at zero failures", () => {
    const [lo, hi] = wilson(37, 2000); // qta6.statistics.intervals.wilson_interval(37, 2000)
    expect(lo).toBeCloseTo(0.013451349814109871, 10);
    expect(hi).toBeCloseTo(0.025394766717736703, 10);
    const [z0, z1] = wilson(0, 1000);
    expect(z0).toBe(0);
    expect(z1).toBeGreaterThan(0);
  });
  it("CSV export quotes commas, quotes and line breaks (RFC 4180)", () => {
    expect(toCsv(["a", "b"], [[1, "x,y"], ['say "hi"', "two\nlines"]])).toBe('a,b\r\n1,"x,y"\r\n"say ""hi""","two\nlines"\r\n');
  });
});
