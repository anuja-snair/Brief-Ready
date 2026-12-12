import { describe, expect, it } from "vitest";
import fixtures from "./research-fixtures.example.json";
import { buildQuestions, detectPii, rulesOnlyAnalysis } from "../src/lib/rules";
import { mergeClientReply } from "../src/lib/reply-merge";

describe("rules-only analysis", () => {
  it("keeps vague style and timing language unresolved while citing the source", () => {
    const result = rulesOnlyAnalysis("Build a modern website quickly for my bakery.");
    expect(result.points.find((point) => point.category === "goal")?.label).toBe("Confirmed");
    expect(result.points.find((point) => point.category === "style")?.label).toBe("Unclear");
    expect(result.points.find((point) => point.category === "deadline")?.label).toBe("Unclear");
    expect(result.points.filter((point) => point.label === "Confirmed").every((point) => point.quotedSpan && "Build a modern website quickly for my bakery.".includes(point.quotedSpan))).toBe(true);
  });

  it("flags email and phone details without returning the values", () => {
    expect(detectPii("Contact me at sam@example.com or +1 (555) 123-4567")).toEqual(["email address", "phone number"]);
  });

  it("checks all 20 illustrative fixtures for quote integrity, not research accuracy", () => {
    expect(fixtures.cases).toHaveLength(20);
    for (const fixture of fixtures.cases) {
      expect(fixture.request).toContain(fixture.expectedQuote);
      const result = rulesOnlyAnalysis(fixture.request);
      expect(result.points.filter((point) => point.label === "Confirmed").every((point) => fixture.request.includes(point.quotedSpan))).toBe(true);
    }
  });

  it("never confirms a sentence that only holds a vague phrase", () => {
    const result = rulesOnlyAnalysis("Build a website. Need it ASAP!");
    expect(result.points.some((point) => point.quotedSpan === "Need it ASAP!")).toBe(false);
    expect(result.points.find((point) => point.category === "deadline")?.label).toBe("Unclear");
  });

  it("recognises 'we need an app' requests and keeps a bare 'app' unclear", () => {
    const request = "Hi, we need an app for our college fest where students can register.";
    const result = rulesOnlyAnalysis(request);
    expect(result.points.find((point) => point.category === "goal")?.label).toBe("Confirmed");
    expect(result.points.find((point) => point.category === "platform")?.label).toBe("Unclear");
    expect(result.points.some((point) => point.category === "feature" && point.label === "Confirmed" && point.quotedSpan === "register")).toBe(true);
  });

  it("recognises contracted content offers and payment wording", () => {
    const result = rulesOnlyAnalysis("Students should pay the entry fee. We'll send the logo and event details.");
    expect(result.points.find((point) => point.category === "integration")?.quotedSpan).toBe("pay the entry fee");
    expect(result.points.find((point) => point.category === "content")?.label).toBe("Confirmed");
    expect(result.points.some((point) => point.category === "other")).toBe(false);
  });

  it("treats 'looks like Zomato' as a vague comparison but not 'we would like a website'", () => {
    const vague = rulesOnlyAnalysis("Build an app. Should look like the Zomato app.");
    expect(vague.points.find((point) => point.category === "style")?.quotedSpan).toBe("look like the Zomato app");
    const wish = rulesOnlyAnalysis("We would like a website for our school.");
    expect(wish.points.find((point) => point.category === "style")?.label).toBe("Missing");
  });

  it("asks for examples when the design wording is vague", () => {
    const result = rulesOnlyAnalysis("Build a website. I like simple websites.");
    const style = result.points.filter((point) => point.category === "style");
    expect(style[0].rationale).toBe("Could you share 2–3 websites or examples whose look you like?");
    expect(buildQuestions(style)[0].prompt).toBe("You mentioned “simple”. Could you share 2–3 websites or examples whose look you like?");
  });

  it("puts the client's words, not the heading, into confirmed points", () => {
    const result = rulesOnlyAnalysis("Need online ordering and a gallery.");
    const features = result.points.filter((point) => point.category === "feature" && point.label === "Confirmed");
    expect(features.map((point) => point.editedValue)).toEqual(["Online ordering", "Gallery"]);
  });

  it("does not let a vague word in a reply confirm anything", () => {
    const initial = rulesOnlyAnalysis("Build a website.").points;
    const updated = mergeClientReply(initial, "Make it modern.");
    expect(updated.find((point) => point.category === "style")?.label).not.toBe("Confirmed");
  });

  it("only takes a real date as a deadline and keeps content apart from deliverables", () => {
    const initial = rulesOnlyAnalysis("Build a website quickly.").points;
    const updated = mergeClientReply(initial, "Please host it on our existing domain. We will provide all the photos and text. We need it by 20 January.");
    expect(updated.find((point) => point.category === "deadline")?.quotedSpan).toBe("We need it by 20 January.");
    expect(updated.find((point) => point.category === "domain")?.quotedSpan).toBe("Please host it on our existing domain.");
    expect(updated.find((point) => point.category === "content")?.quotedSpan).toBe("We will provide all the photos and text.");
    expect(updated.find((point) => point.category === "deliverable")?.label).toBe("Missing");
  });

  it("merges a client's exact reply quote and leaves assumptions separate", () => {
    const initial = rulesOnlyAnalysis("Build a website.").points;
    const updated = mergeClientReply(initial, "The site should have 5 pages.");
    const scope = updated.find((point) => point.category === "scope");
    expect(scope?.label).toBe("Confirmed");
    expect(scope?.quotedSpan).toBe("The site should have 5 pages.");
    expect(scope?.source).toBe("client reply");
  });
});
describe("'would be nice' and repeated quotes", () => {
  it("asks whether a nice-to-have is needed, not for design references, and only once", async () => {
    const { buildQuestions, flagVagueTerms } = await import("../src/lib/rules");
    const base = { rationale: "", source: "request", verified: false } as const;
    const points = flagVagueTerms([
      { ...base, id: "a", point: "Online payment", category: "integration", label: "Confirmed", quotedSpan: "Online payment would be nice", editedValue: "Online payment" },
      { ...base, id: "b", point: "Payment", category: "feature", label: "Confirmed", quotedSpan: "payment would be nice", editedValue: "Payment" },
      { ...base, id: "c", point: "Calm look", category: "style", label: "Confirmed", quotedSpan: "nice and calm", editedValue: "Calm look" },
    ] as never);
    const questions = buildQuestions(points);
    const prompts = questions.map((question) => question.prompt).join("\n");
    expect(prompts).toContain("must-have for the first version, or optional?");
    expect(prompts.match(/would be nice/g)?.length).toBe(1);
    expect(points.find((point) => point.id === "c")?.label).toBe("Unclear");
    expect(prompts).not.toMatch(/would be nice”\. Could you share/);
  });
});
