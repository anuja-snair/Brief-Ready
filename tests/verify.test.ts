import { describe, expect, it } from "vitest";
import { verifyModelPoints } from "../src/lib/verify";

describe("quote verification", () => {
  it("keeps Confirmed only when its quote is an exact substring", () => {
    const result = verifyModelPoints(
      [{ point: "Ordering", category: "feature", label: "Confirmed", quotedSpan: "online ordering" }],
      "Need online ordering for the bakery.",
    );
    expect(result[0].label).toBe("Confirmed");
  });

  it("downgrades a missing or invented quote", () => {
    const result = verifyModelPoints(
      [
        { point: "Pages", category: "scope", label: "Confirmed", quotedSpan: "five pages" },
        { point: "Deadline", category: "deadline", label: "Confirmed", quotedSpan: "" },
      ],
      "Build a bakery site.",
    );
    expect(result.map(({ label }) => label)).toEqual(["Unclear", "Missing"]);
  });

  it("never promotes Assumed to Confirmed", () => {
    const result = verifyModelPoints(
      [{ point: "Five pages", category: "scope", label: "Assumed", quotedSpan: "five pages" }],
      "Build a five pages website.",
    );
    expect(result[0].label).toBe("Assumed");
  });
});