import { describe, expect, it } from "vitest";
import { rulesOnlyAnalysis } from "../src/lib/rules";
import { mergeClientReply, parseReply } from "../src/lib/reply-merge";

// The reply the team tested with on the live site (labels, bold markup and a bullet).
const labelledReply = [
  "**Deliverables:** We need a complete, responsive bakery website where customers can explore our products, view images and place orders online.",
  "**Pages:** Home, About Us, Menu/Products, Product Details, Gallery, Online Ordering, Contact Us and Admin Dashboard.",
  "- Customers should be able to upload reference images when ordering customized cakes.",
  "**Deadline:** We would like the website completed within 5 weeks.",
  "**Budget:** Our maximum budget is ₹20,000, excluding domain registration and hosting charges.",
  "**Payments:** We haven't decided whether to offer online payments or cash on pickup.",
].join("\n");

const find = (points: ReturnType<typeof mergeClientReply>, category: string) => points.find((point) => point.category === category);

describe("reading a client's reply", () => {
  const initial = rulesOnlyAnalysis("Build a modern website quickly for my bakery. Need online ordering and a gallery. Budget 20k.").points;
  const updated = mergeClientReply(initial, labelledReply);

  it("strips labels and bold markup from quotes but keeps them verbatim", () => {
    expect(find(updated, "scope")?.quotedSpan).toBe("Home, About Us, Menu/Products, Product Details, Gallery, Online Ordering, Contact Us and Admin Dashboard.");
    expect(find(updated, "deadline")?.quotedSpan).toBe("We would like the website completed within 5 weeks.");
    // "would like" is a wish, not a vague comparison, so the deadline is confirmed.
    expect(find(updated, "deadline")?.label).toBe("Confirmed");
    for (const point of updated.filter((item) => item.source === "client reply")) {
      expect(labelledReply).toContain(point.quotedSpan);
      expect(point.quotedSpan).not.toContain("**");
    }
  });

  it("sends a labelled line only to its own item", () => {
    expect(find(updated, "deliverable")?.label).toBe("Confirmed");
    expect(find(updated, "budget")?.quotedSpan).toContain("₹20,000");
    expect(find(updated, "content")?.label).toBe("Missing");
    expect(find(updated, "domain")?.label).toBe("Missing");
    expect(find(updated, "acceptance")?.label).toBe("Missing");
    expect(find(updated, "style")?.label).toBe("Unclear");
  });

  it("keeps an undecided answer Unclear", () => {
    expect(find(updated, "integration")?.label).toBe("Unclear");
    expect(find(updated, "integration")?.rationale).toBe("The client hasn't decided this yet.");
  });

  it("maps numbered answers to the questions in the order they were sent", () => {
    const points = rulesOnlyAnalysis("Build a website.").points;
    const merged = mergeClientReply(points, "1. Six pages is fine\n2. We'll send all the photos", ["scope", "content"]);
    expect(find(merged, "scope")?.quotedSpan).toBe("Six pages is fine");
    expect(find(merged, "content")?.quotedSpan).toBe("We'll send all the photos");
  });

  it("splits lines into clauses with labels and numbers", () => {
    expect(parseReply("**Budget:** ₹30,000.\n3. By March")).toEqual([
      { quote: "₹30,000.", label: "budget", number: undefined },
      { quote: "By March", label: undefined, number: 3 },
    ]);
  });

  it("recognises a colour theme as the answer to the design question", () => {
    const points = rulesOnlyAnalysis("Build a website for my bakery. I like simple websites with warm colours.").points;
    const reply = "Hi,\nFor the first version, I want a simple and attractive homepage with our bakery name and featured products. The website should have a warm colour theme with cream, brown and pastel shades.\nThanks!";
    const style = find(mergeClientReply(points, reply), "style");
    expect(style?.label).toBe("Confirmed");
    expect(style?.quotedSpan).toBe("The website should have a warm colour theme with cream, brown and pastel shades.");
  });

  it("accepts a concrete design answer even when it also uses vague words", () => {
    const points = rulesOnlyAnalysis("Build a website for my bakery. I like simple websites.").points;
    const reply = "I prefer a simple, clean and modern design with warm colours like cream, light brown and pastel shades.";
    expect(find(mergeClientReply(points, reply), "style")?.label).toBe("Confirmed");
  });

  it("still sends a purely vague answer back", () => {
    const points = rulesOnlyAnalysis("Build a website for my bakery. I like simple websites.").points;
    expect(find(mergeClientReply(points, "Design: just make it modern."), "style")?.label).toBe("Unclear");
  });
});
