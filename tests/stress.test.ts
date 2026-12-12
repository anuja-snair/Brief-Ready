import { describe, expect, it } from "vitest";
import { combineWithRules } from "../src/lib/groq";
import { questionsMessage, briefMessage } from "../src/lib/messages";
import { mergeClientReply } from "../src/lib/reply-merge";
import { rulesOnlyAnalysis } from "../src/lib/rules";
import type { BriefPoint } from "../src/lib/types";

const find = (points: BriefPoint[], category: BriefPoint["category"]) => points.filter((point) => point.category === category);

describe("five hard client scenarios", () => {
  it("1. a contradiction is asked about, never confirmed", () => {
    const { points, questions } = rulesOnlyAnalysis("I need a website for my bakery with online payments. Actually, I don't want online payments, customers will pay in the shop.");
    const payments = find(points, "integration");
    expect(payments.every((point) => point.label !== "Confirmed")).toBe(true);
    expect(payments[0].conflictsWith).toBeTruthy();
    expect(questions.map((question) => question.prompt).join("\n")).toMatch(/and also “I don't want online payments”\. Which one is right\?/);
    const cafe = rulesOnlyAnalysis("I'd like online payments. Actually, I don't want online payments.");
    expect(cafe.questions.map((question) => question.prompt).join("\n")).toContain("You mentioned “I'd like online payments” and also “I don't want online payments”. Which one is right?");
  });

  it("…and the same in Malayalam questions", () => {
    const { points, questions } = rulesOnlyAnalysis("I need a website for my bakery with online payments. Actually, I don't want online payments.");
    expect(questionsMessage(points, questions, "whatsapp", "ml")).toContain("ഇതിൽ ഏതാണ് ശരി?");
  });

  it("a plain 'no' answers the question instead of confirming the opposite", () => {
    const payments = find(rulesOnlyAnalysis("I need a website for my bakery. No online payments please.").points, "integration");
    expect(payments).toHaveLength(1);
    expect(payments[0].quotedSpan).toBe("No online payments please");
  });

  it("a 'no' the AI misread is corrected too", () => {
    const source = "I need a website for my bakery. I don't want online payments.";
    const fromAi: BriefPoint[] = [
      { id: "a", point: "Online payments", category: "integration", label: "Confirmed", quotedSpan: "online payments", source: "request", rationale: "", impact: "medium", verified: false, editedValue: "Online payments" },
    ];
    const payments = find(combineWithRules(fromAi, source).points, "integration");
    expect(payments[0].quotedSpan).toBe("I don't want online payments");
    expect(payments[0].editedValue).toBe("I don't want online payments");
  });

  it("2. an extremely vague request confirms nothing it can't quote", () => {
    const { points } = rulesOnlyAnalysis("I want something modern, attractive, affordable and ASAP.");
    expect(points.filter((point) => point.label === "Confirmed")).toHaveLength(0);
    expect(find(points, "deadline")[0].label).toBe("Unclear");
    expect(find(points, "style")[0].label).toBe("Unclear");
  });

  it("3. a changed requirement in a reply updates the agreed item and says what it was", () => {
    const points = rulesOnlyAnalysis("I need a 5 page website for my salon. Budget 30,000 rupees. Need it by 20 January.").points;
    const updated = mergeClientReply(points, "Sorry, we now need 8 pages instead of 5.");
    const scope = find(updated, "scope")[0];
    expect(scope.quotedSpan).toContain("8 pages");
    expect(scope.rationale).toContain("Before: “5 page”");
    expect(find(updated, "deadline")[0].quotedSpan).toBe("by 20 January");
    expect(find(mergeClientReply(points, "Thanks, looks good.") , "scope")[0].quotedSpan).toBe("5 page");
  });

  it("4. a Hinglish request keeps the client's words and asks about the vague ones", () => {
    const { points } = rulesOnlyAnalysis("Mujhe apni bakery ke liye website chahiye. Design modern hona chahiye. Jaldi chahiye, budget 20k hai.");
    expect(find(points, "deadline")[0].label).toBe("Unclear");
    expect(find(points, "budget")[0].label).toBe("Unclear");
    for (const point of points) if (point.quotedSpan) expect("Mujhe apni bakery ke liye website chahiye. Design modern hona chahiye. Jaldi chahiye, budget 20k hai.").toContain(point.quotedSpan);
  });

  it("5. a long request with exclusions, a full date and a budget in rupees", () => {
    const request = "We run a chain of 3 cafes in Kochi. We need a website with menu, online ordering and table booking, but no mobile app for now. Payments via Razorpay. Budget is 60,000 rupees. We need it by 15 February. No blog needed. We'll provide all photos. Design should be clean like Blue Tokai's website.";
    const { points } = rulesOnlyAnalysis(request);
    expect(find(points, "deadline")[0].quotedSpan).toBe("by 15 February");
    expect(find(points, "budget")[0]).toMatchObject({ label: "Confirmed", quotedSpan: "Budget is 60,000 rupees" });
    expect(find(points, "exclusion").map((point) => point.quotedSpan)).toEqual(["no mobile app for now", "No blog needed."]);
    expect(find(points, "goal").some((point) => /no mobile app/.test(point.quotedSpan))).toBe(false);
    expect(find(points, "style")[0].quotedSpan).toBe("like Blue Tokai's website");
    expect(briefMessage(points, "agreed", "text")).toMatch(/Not included: No mobile app for now, No blog needed/);
  });
});
