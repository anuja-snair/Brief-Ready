import * as chrono from "chrono-node";
import { flagVagueTerms } from "./rules";
import type { BriefPoint, PointCategory } from "./types";
import { toAsciiDigits } from "./language";

/**
 * Reading a client's reply.
 *
 * A reply is split into clauses. Each clause can answer an open item in three
 * ways, strongest first:
 *   1. a numbered answer ("1. 20 January") answers question 1 as it was sent;
 *   2. a labelled line ("Deadline: within 5 weeks") answers that item only;
 *   3. a plain sentence answers any item whose pattern it clearly matches.
 * The quote kept is always an exact substring of the reply, with list markers,
 * numbers, labels and **bold** markup left outside it.
 */

export interface Clause {
  quote: string;
  label?: PointCategory;
  number?: number;
}

const labelWords: [RegExp, PointCategory][] = [
  [/^(deadline|timeline|time ?frame|delivery date|due date|launch( date)?|when)$/i, "deadline"],
  [/^(budget|cost|costs|price|pricing|fee|fees)$/i, "budget"],
  [/^(pages?|screens?|sections?|site ?map|scope)$/i, "scope"],
  [/^(payments?|payment methods?|integrations?|checkout)$/i, "integration"],
  [/^(deliverables?|what to deliver|handover)$/i, "deliverable"],
  [/^(content|copy|text|photos?|images?|content owner)$/i, "content"],
  [/^(domain|hosting|domain and hosting|domain & hosting)$/i, "domain"],
  [/^(design|style|branding|brand|look|design references?|references?)$/i, "style"],
  [/^(features?|functionality|core functionality)$/i, "feature"],
  [/^(platform|devices?)$/i, "platform"],
  [/^(goal|purpose|aim|project goal)$/i, "goal"],
  [/^(definition of done|done|acceptance|acceptance criteria|sign[- ]?off|approval)$/i, "acceptance"],
];

// Plain sentences must be specific to count. Vague words such as "modern" never confirm anything.
const plainMatchers: Partial<Record<PointCategory, RegExp>> = {
  scope: /\b\d+\s*(?:pages?|screens?|sections?)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(?:pages?|screens?|sections?)\b/i,
  budget: /(?:₹|\$|€|£)\s?\d|\b\d[\d,.]*\s*(?:k|lakh|lakhs|rupees|inr|usd|dollars)\b|\b(?:rs\.?|rupees?|inr|usd|dollars?)\b[^.]{0,20}\d|\b\d{1,3}(?:,\d{2,3})+\b|\bbudget\b/i,
  content: /\b(?:we|i|they|client)(?:['’]ll|\s+will|\s+can)\s+(?:provide|send|supply|write|share|give)\b|\b(?:content|copy|text|photos?|images?)\s+(?:will\s+be\s+)?(?:provided|supplied|sent|written)\b/i,
  platform: /\b(?:website|web app|mobile app|ios|android|browser|responsive)\b/i,
  integration: /\b(?:payments?|pay|stripe|razorpay|upi|checkout|integrat\w*|cash on (?:delivery|pickup))\b/i,
  domain: /\b(?:our|existing|own|we have|we['’]ll|we will|you can|please)\b[^.]{0,40}\b(?:domain|hosting)\b|\b(?:domain|hosting)\b[^.]{0,40}\b(?:handle|provide|set up|setup|own|existing|manage)\b/i,
  acceptance: /\b(?:definition of done|considered (?:complete|done|finished)|sign[- ]?off|done when|complete when|finished when|acceptance)\b/i,
  style: /\b(?:brand colou?rs?|our logo|brand guidelines?|style guide|looks? like|similar to|inspired by|design references?|colou?rs?|colou?r (?:scheme|theme|palette)s?|themes?|shades|palette|fonts?|look and feel|layout)\b/i,
  feature: /\b(?:login|sign[- ]?up|register|registration|gallery|ordering|order online|search|dashboard|booking|reviews?|cart|newsletter)\b/i,
  goal: /\b(?:goal|purpose|aim)\b/i,
  deliverable: /\b(?:deliverables?|hand ?over|source code|design files|documentation|training)\b/i,
};

const undecided = new RegExp([
  /\b(?:haven['’]?t|have not|has not|hasn['’]?t|not yet)\s+(?:decided|confirmed|chosen|finalised|finalized)\b|\bundecided\b|\bnot sure\b|\bto be decided\b|\btbd\b|\bmaybe\b|\bstill deciding\b/.source,
  // Hinglish
  /\bpata\s+nahi\b|\babhi\s+(?:decide|tay|tey|fix)\s+nahi\b|\bsocha\s+nahi\b|\bsochenge\b|\bbaad\s+mein\s+batayenge\b/.source,
  // Hindi, Malayalam, Tamil
  /पता नहीं|तय नहीं|अभी सोचा नहीं|बाद में बताएंगे|തീരുമാനിച്ചിട്ടില്ല|അറിയില്ല|ഉറപ്പില്ല|പിന്നെ പറയാം|முடிவு செய்யவில்லை|தெரியவில்லை|இன்னும் முடிவு|பிறகு சொல்கிறேன்/.source,
].join("|"), "i");

function labelFor(word: string): PointCategory | undefined {
  return labelWords.find(([pattern]) => pattern.test(word.trim()))?.[1];
}

/** Splits a reply into clauses, keeping each quote an exact substring of the reply. */
export function parseReply(reply: string): Clause[] {
  const clauses: Clause[] = [];
  for (const rawLine of reply.split(/\n+/)) {
    let line = rawLine.replace(/^\s*(?:[-*•]\s+)/, "");
    let number: number | undefined;
    let label: PointCategory | undefined;

    // Numbers may be written in Hindi, Malayalam or Tamil digits too ("१. …").
    const numbered = line.match(/^\s*([0-9\u0966-\u096F\u0D66-\u0D6F\u0BE6-\u0BEF]{1,2})[.)]\s+(.+)$/);
    if (numbered) { number = Number(toAsciiDigits(numbered[1])); line = numbered[2]; }

    const labelled = line.match(/^\s*(?:\*\*|__)?([A-Za-z][A-Za-z /&-]{0,30}?)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.+)$/);
    if (labelled && labelFor(labelled[1])) { label = labelFor(labelled[1]); line = labelled[2]; }

    const sentences = line.match(/[^.!?।]+(?:[.!?।]+|$)/g)?.map((item) => item.replace(/\*\*|__/g, "").trim()).filter(Boolean) ?? [];
    for (const sentence of sentences) {
      // Markup was removed, so fall back to the raw text if the cleaned sentence is not verbatim.
      const quote = reply.includes(sentence) ? sentence : line.trim();
      clauses.push({ quote, label, number });
    }
  }
  return clauses;
}

function plainMatch(category: PointCategory, text: string): boolean {
  if (category === "deadline") {
    return Boolean(chrono.parseDate(text, new Date(), { forwardDate: true })) || /\b\d+\s*(?:days?|weeks?|months?)\b/i.test(text);
  }
  if (category === "domain" && /\bexclud/i.test(text)) return false;
  return plainMatchers[category]?.test(text) ?? false;
}

/**
 * Updates open (Unclear or Missing) points from a client's reply.
 * `questionCategories` is the order of the numbered questions that were sent,
 * so "2. Six pages" answers whatever question 2 was about.
 */
/**
 * Does an answer carry something concrete beyond vague words? "Simple, clean and
 * modern with cream and pastel shades" does (the colours); "make it modern" does not.
 * A concrete answer from the client is accepted even if it also uses vague words,
 * so the same question is never asked again and again.
 */
export function hasConcreteDetail(category: PointCategory, quote: string): boolean {
  if (category === "style") {
    return /\b(?:cream|brown|beige|white|black|blue|navy|green|red|pink|pastel|gold|orange|purple|grey|gray|yellow|maroon|teal|colou?rs?|palette|shades?|fonts?|typeface|logo|brand|theme)\b|https?:\/\/|www\.|\b[A-Z][\w-]+\.(?:com|in|co)\b/i.test(quote);
  }
  if (category === "deadline") return Boolean(chrono.parseDate(quote, new Date(), { forwardDate: true })) || /\b\d+\s*(?:days?|weeks?|months?)\b/i.test(quote);
  if (category === "budget") return /(?:₹|\$|€|£)\s?\d|\b\d[\d,.]*\s*(?:k|lakh|lakhs|rupees|inr|usd|dollars)?\b/i.test(quote);
  // Elsewhere, anything more than a few words is treated as a real answer.
  return quote.split(/\s+/).filter(Boolean).length >= 4;
}

// Answers specific enough to show which question they belong to, whatever number the client wrote.
const telltale: PointCategory[] = ["deadline", "budget", "scope", "content", "integration", "domain"];

/**
 * Which item a numbered answer belongs to. Normally the question with that number, but
 * if the answer clearly belongs to one other item ("4. UPI and card payments" under a
 * renumbered list), it goes there instead. Undecided answers keep their number.
 */
export function categoryForNumbered(clause: Clause, questionCategories: PointCategory[]): PointCategory | undefined {
  if (clause.number === undefined) return undefined;
  const byNumber = questionCategories[clause.number - 1];
  if (byNumber && plainMatch(byNumber, clause.quote)) return byNumber;
  if (undecided.test(clause.quote)) return byNumber;
  const fits = telltale.filter((category) => plainMatch(category, clause.quote));
  return fits.length === 1 ? fits[0] : byNumber;
}

export function mergeClientReply(points: BriefPoint[], reply: string, questionCategories: PointCategory[] = []): BriefPoint[] {
  const clauses = parseReply(reply).map((clause) => ({ ...clause, target: categoryForNumbered(clause, questionCategories) }));
  const updated = points.map((point) => {
    if (point.label !== "Missing" && point.label !== "Unclear") return point;
    const clause =
      clauses.find((item) => item.number !== undefined && item.target === point.category)
      ?? clauses.find((item) => item.number === undefined && item.label === point.category)
      ?? clauses.find((item) => item.number === undefined && item.label === undefined && plainMatch(point.category, item.quote));
    if (!clause || !reply.includes(clause.quote)) return point;
    const notDecided = undecided.test(clause.quote);
    return {
      ...point,
      label: notDecided ? "Unclear" as const : "Confirmed" as const,
      quotedSpan: clause.quote,
      source: "client reply" as const,
      rationale: notDecided ? "The client hasn't decided this yet." : "Confirmed from the client's reply.",
      verified: false,
      editedValue: clause.quote,
    };
  });
  // Only answers with nothing concrete in them are sent back as vague.
  return updated.map((point, index) => {
    const answered = point !== points[index] && point.source === "client reply" && point.label === "Confirmed";
    return answered && hasConcreteDetail(point.category, point.quotedSpan) ? point : flagVagueTerms([point])[0];
  });
}
