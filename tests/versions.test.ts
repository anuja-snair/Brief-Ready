import { describe, expect, it } from "vitest";
import { addVersion, changesBetween, compareRows, describeCategory, maxVersions, sanitiseVersions } from "../src/lib/versions";
import type { BriefPoint } from "../src/lib/types";

const point = (id: string, extra: Partial<BriefPoint>): BriefPoint => ({
  id,
  point: "Deadline",
  category: "deadline",
  label: "Missing",
  quotedSpan: "",
  source: "request",
  rationale: "",
  impact: "high",
  verified: false,
  editedValue: "",
  ...extra,
});

const asap = [point("d", { label: "Unclear", quotedSpan: "ASAP" }), point("b", { category: "budget", point: "Budget" })];
const dated = [point("d", { label: "Confirmed", point: "20 January", quotedSpan: "20 January", source: "client reply" }), point("b", { category: "budget", point: "Budget" })];

describe("describing a decision", () => {
  it("reads open, confirmed and suggested points plainly", () => {
    expect(describeCategory(asap, "deadline")).toBe("unclear (“ASAP”)");
    expect(describeCategory(asap, "budget")).toBe("missing");
    expect(describeCategory(dated, "deadline")).toBe("20 January");
    expect(describeCategory([point("x", { label: "Assumed", editedValue: "4 weeks" })], "deadline")).toBe("4 weeks (suggestion)");
    expect(describeCategory([point("x", { label: "Assumed", editedValue: "4 weeks", verified: true })], "deadline")).toBe("4 weeks (suggestion checked)");
    expect(describeCategory(asap, "domain")).toBe("not mentioned");
  });
});

describe("versions", () => {
  it("starts with a summary of the review", () => {
    const list = addVersion([], asap, "review", "", 1000);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ number: 1, cause: "review", at: 1000 });
    expect(list[0].changes[0]).toBe("0 stated, 1 vague, 1 missing");
  });

  it("records what a client reply changed, and which reply it was", () => {
    const list = addVersion(addVersion([], asap, "review"), dated, "reply", "Deadline: 20 January");
    expect(list[1]).toMatchObject({ number: 2, cause: "reply", note: "Deadline: 20 January" });
    expect(list[1].changes).toEqual(["Deadline: unclear (“ASAP”) → 20 January"]);
  });

  it("skips a version when nothing visible changed", () => {
    const list = addVersion([], asap, "review");
    expect(addVersion(list, structuredClone(asap), "edit")).toBe(list);
  });

  it("keeps its own copy, so later edits cannot change history", () => {
    const points = structuredClone(asap);
    const list = addVersion([], points, "review");
    points[0].label = "Confirmed";
    expect(list[0].points[0].label).toBe("Unclear");
  });

  it("restoring adds a new version instead of deleting later ones", () => {
    let list = addVersion([], asap, "review");
    list = addVersion(list, dated, "reply", "Deadline: 20 January");
    list = addVersion(list, list[0].points, "restore", "Version 1");
    expect(list.map((item) => item.number)).toEqual([1, 2, 3]);
    expect(list[2]).toMatchObject({ cause: "restore", note: "Version 1" });
    expect(list[2].changes).toEqual(["Deadline: 20 January → unclear (“ASAP”)"]);
  });

  it("keeps the newest versions when the limit is reached, with numbers still counting up", () => {
    let list = addVersion([], asap, "review");
    for (let i = 0; i < maxVersions + 5; i += 1) list = addVersion(list, i % 2 ? asap : dated, "edit");
    expect(list).toHaveLength(maxVersions);
    expect(list.at(-1)?.number).toBe(maxVersions + 6);
  });

  it("compares two versions row by row, marking the changed decisions", () => {
    const rows = compareRows(asap, dated);
    expect(rows.map((row) => [row.title, row.changed])).toEqual([["Deadline", true], ["Budget", false]]);
    expect(changesBetween(asap, asap)).toEqual([]);
  });

  it("ignores damaged saved history", () => {
    expect(sanitiseVersions("nope")).toEqual([]);
    expect(sanitiseVersions([{ number: 1 }, null, { number: 2, at: 5, cause: "edit", points: [], changes: [3, "ok"] }])).toEqual([
      { number: 2, at: 5, cause: "edit", points: [], changes: ["ok"], id: "v2", note: "" },
    ]);
  });
});
