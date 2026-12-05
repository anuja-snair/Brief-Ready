import * as chrono from "chrono-node";
import { decisionChecklist } from "./rules";
import { verifyModelPoints } from "./verify";
import type { BriefPoint } from "./types";

const replyMatchers: Record<string, RegExp> = {
  // Plurals and digits are allowed ("5 pages", "photos"). Vague words such as
  // "modern" or "simple" are deliberately absent: they never confirm anything.
  scope: /\b(\d+\s*(?:pages?|screens?|sections?)|pages?|screens?|sections?|one|two|three|four|five|six|seven|eight|nine|ten)\b/i,
  budget: /(₹|\$|\b(?:budget|rs\.?|inr|usd|cost|price|\d+\s*[kK])\b)/i,
  content: /\b(content|copy|texts?|photos?|images?|we will|i will|client will)\b/i,
  platform: /\b(web|website|mobile|ios|android|apps?|browser)\b/i,
  integration: /\b(payments?|stripe|razorpay|upi|checkout|integrations?)\b/i,
  domain: /\b(domain|hosting|host|server)\b/i,
  acceptance: /\b(complete|done|approved|tested|working|acceptance)\b/i,
  style: /\b(references?|colou?rs?|fonts?|brand|logo)\b/i,
  feature: /\b(login|register|registration|gallery|ordering|search|dashboard|booking|features?)\b/i,
  goal: /\b(build|create|make|develop|goal|purpose)\b/i,
  deliverable: /\b(deliverables?|hand ?over|source code|design files|report|training|documentation)\b/i,
};

export function mergeClientReply(points: BriefPoint[], reply: string): BriefPoint[] {
  const sentences = reply.match(/[^.!?\n]+(?:[.!?]+|$)/g)?.map((item) => item.trim()).filter(Boolean) ?? [];
  const changed = new Set<string>();
  const candidates = points.map((point) => {
    if (point.label !== "Missing" && point.label !== "Unclear") return point;
    // A deadline needs a real date or duration ("by 20 January", "in 3 weeks"),
    // found by the date parser; a word like "on" alone is not enough.
    const matches = (sentence: string) => point.category === "deadline"
      ? Boolean(chrono.parseDate(sentence, new Date(), { forwardDate: true })) || /\b\d+\s*(?:days?|weeks?|months?)\b/i.test(sentence)
      : replyMatchers[point.category]?.test(sentence) ?? false;
    const quote = sentences.find(matches);
    if (!quote) return point;
    changed.add(point.id);
    return {
      ...point,
      label: "Confirmed" as const,
      quotedSpan: quote,
      source: "client reply" as const,
      rationale: "Confirmed from the client's reply.",
      verified: false,
      editedValue: quote,
    };
  });

  return candidates.map((point) => {
    if (!changed.has(point.id)) return point;
    const decision = decisionChecklist.find((item) => item.category === point.category);
    const quoteIsVerbatim = sentences.includes(point.quotedSpan);
    if (!quoteIsVerbatim) {
      return { ...point, label: "Unclear", quotedSpan: "", rationale: "Reply quote could not be verified." };
    }
    return decision ? point : { ...point, label: "Unclear" };
  });
}

export function verifyReplyQuote(point: BriefPoint, reply: string): BriefPoint {
  if (point.label !== "Confirmed" || point.source !== "client reply") return point;
  const verified = verifyModelPoints(
    [{
      point: point.point,
      category: point.category,
      label: point.label,
      quotedSpan: point.quotedSpan,
      rationale: point.rationale,
    }],
    reply,
  )[0];
  return { ...point, ...verified, source: "client reply" };
}