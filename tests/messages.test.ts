import { describe, expect, it } from "vitest";
import { rulesOnlyAnalysis } from "../src/lib/rules";
import { briefMessage, questionsMessage } from "../src/lib/messages";

const { points, questions } = rulesOnlyAnalysis("Build a website for my bakery. Need online ordering and a gallery.");
const date = new Date("2026-12-05T10:00:00");

describe("messages for the client", () => {
  it("writes a friendly WhatsApp message with what is known and numbered questions", () => {
    const text = questionsMessage(points, questions, "whatsapp");
    expect(text.startsWith("Hi! Thanks for sharing the details of your project.")).toBe(true);
    expect(text).toContain("• Core functionality: Online ordering, Gallery");
    expect(text).toContain(`1. ${questions[0].prompt}`);
    expect(text).not.toContain("Why it matters");
  });

  it("writes an email with a subject, reasons and a sign-off", () => {
    const text = questionsMessage(points, questions, "email");
    expect(text.split("\n")[0]).toBe("Subject: A few questions before I quote your project");
    expect(text).toContain(`   ${questions[0].whyWeAsk}`);
    expect(text.trim().endsWith("[Your name]")).toBe(true);
  });

  it("splits the draft brief into agreed and still to confirm", () => {
    const text = briefMessage(points, "draft", "text", date);
    expect(text).toContain("Date: 5 December 2026");
    expect(text.indexOf("Agreed so far")).toBeLessThan(text.indexOf("Still to confirm"));
    expect(text).toContain("- Deadline");
    expect(text).not.toContain("source:");
  });

  it("groups the agreed brief into sections with approval lines", () => {
    const text = briefMessage(points, "agreed", "markdown", date);
    expect(text).toContain("## Scope");
    expect(text).toContain("## Timeline and budget");
    expect(text).toContain("- [ ] Online ordering");
    expect(text).toContain("Signature: ____________________");
  });
});
