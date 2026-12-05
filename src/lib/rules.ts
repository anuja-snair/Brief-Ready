import * as chrono from "chrono-node";
import { impactFor, verifyModelPoints } from "./verify";
import type {
  AnalysisResult,
  BriefPoint,
  ClientQuestion,
  ModelPoint,
  PointCategory,
} from "./types";

const comparison = /\b(?:looks?|feels?|something|exactly)\s+like\s+[^,.!?]+|\bsimilar\s+to\s+[^,.!?]+|\binspired\s+by\s+[^,.!?]+|\blike\s+(?:the\s+)?[A-Z][\w.-]+(?:\s+(?:app|site|website|store))?/;

export const vagueTerms: { pattern: RegExp; question: string }[] = [
  { pattern: /\bmodern\b/i, question: "Could you share 2-3 visual references for ‘modern’?" },
  { pattern: /\bquickly\b/i, question: "What date do you need this delivered by?" },
  { pattern: /\basap\b/i, question: "What is the exact deadline?" },
  { pattern: /\bsimple\b/i, question: "Which specific outcomes should the first version include?" },
  { pattern: /\buser[- ]friendly\b/i, question: "What should a user be able to do easily?" },
  // A comparison ("looks like the Zomato app", "similar to Airbnb", "like Airbnb"), not "we would like…".
  { pattern: comparison, question: "Which parts of that reference should we use as inspiration?" },
  { pattern: /\b(?:soon|urgent(?:ly)?|fast)\b/i, question: "What date do you need this delivered by?" },
  { pattern: /\b(?:clean|sleek|nice|attractive|beautiful|professional)\b/i, question: "Could you share 2-3 references that show the look you want?" },
  { pattern: /\b(?:cheap|affordable|low[- ]cost)\b/i, question: "What budget range should we plan for?" },
  { pattern: /\b(?:easy to use|intuitive)\b/i, question: "What should a user be able to do easily?" },
];

const designQuestion = "Could you share 2–3 websites or examples whose look you like?";

/** The question that settles a vague phrase; design wording always asks for examples. */
export function clarifyFor(category: PointCategory, quote: string): string | undefined {
  const vague = vagueTerms.find(({ pattern }) => pattern.test(quote));
  if (!vague) return undefined;
  return category === "style" && !comparison.test(quote) ? designQuestion : vague.question;
}

/**
 * A quote can be genuine and still vague: "Need it ASAP!" is in the request but
 * settles nothing. Any Confirmed point whose quote holds a vague term becomes
 * Unclear, with the question that would settle it.
 */
export function flagVagueTerms(points: BriefPoint[]): BriefPoint[] {
  return points.map((point) => {
    // The goal sentence often carries vague words ("a modern website for my bakery")
    // while still stating the goal clearly; those words get their own style or
    // deadline points, so the goal itself stays Confirmed.
    if (point.label !== "Confirmed" || point.category === "goal") return point;
    const question = clarifyFor(point.category, point.quotedSpan);
    if (question) return { ...point, label: "Unclear", rationale: question };
    // "Budget 20k" names an amount but not the currency or what it covers.
    if (point.category === "budget" && !/₹|\$|€|£|\b(?:rs\.?|inr|usd|eur|gbp|rupees?|dollars?)\b/i.test(point.quotedSpan)) {
      return { ...point, label: "Unclear", rationale: "Currency and inclusions are not explicit." };
    }
    return point;
  });
}

export const decisionChecklist: {
  category: PointCategory;
  title: string;
  question: string;
}[] = [
  { category: "goal", title: "Project goal", question: "What outcome should this project achieve?" },
  { category: "deliverable", title: "Deliverables", question: "What exactly should be delivered?" },
  { category: "scope", title: "Pages or screens", question: "Which pages or screens are in scope?" },
  { category: "feature", title: "Core functionality", question: "Which features must be included?" },
  { category: "style", title: "Design references", question: "Are there visual references or brand guidelines?" },
  { category: "content", title: "Content owner", question: "Who will provide the text, images and other content?" },
  { category: "deadline", title: "Deadline", question: "What is the target launch or delivery date?" },
  { category: "budget", title: "Budget", question: "What is the budget and what costs should it include?" },
  { category: "platform", title: "Platform", question: "Which platform or devices should this support?" },
  { category: "integration", title: "Integrations and payments", question: "Are any integrations or payment methods required?" },
  { category: "domain", title: "Domain and hosting", question: "Who will handle the domain and hosting?" },
  { category: "acceptance", title: "Definition of done", question: "What will make you consider the work complete?" },
];

const categoryMatchers: [PointCategory, RegExp][] = [
  ["budget", /\b(budget|₹|rs\.?|inr|\$|usd|cost|price)\b/i],
  ["deadline", /\b(by\s+\w+|deadline|launch|due|date|asap|quickly|within\s+\d+)\b/i],
  ["content", /\b(content|copy|text|photo|image|provide|supply)\b/i],
  ["platform", /\b(platform|mobile|web app|website|ios|android|desktop)\b/i],
  ["integration", /\b(payment|checkout|integrat|stripe|razorpay|orders?)\b/i],
  ["domain", /\b(domain|hosting|host|server)\b/i],
  ["style", /\b(modern|simple|style|design|reference|looks? like|similar to)\b/i],
  ["acceptance", /\b(done|complete|acceptance|success|approved)\b/i],
  ["scope", /\b(pages?|screens?|sections?|number of)\b/i],
  ["feature", /\b(feature|login|register|gallery|ordering|search|dashboard|booking)\b/i],
  ["goal", /\b(build|create|make|develop|website|app|site|project)\b/i],
];

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function detectPii(text: string): string[] {
  const warnings: string[] = [];
  if (/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text)) warnings.push("email address");
  if (/(?:\+?\d[\d ()-]{7,}\d)/.test(text)) warnings.push("phone number");
  return warnings;
}

export function categoryFor(text: string): PointCategory {
  return categoryMatchers.find(([, pattern]) => pattern.test(text))?.[0] ?? "other";
}

export function rulesOnlyAnalysis(source: string): AnalysisResult {
  const sentences = source.match(/[^.!?\n]+(?:[.!?]+|$)/g)?.map((item) => item.trim()).filter(Boolean) ?? [];
  const modelPoints: ModelPoint[] = [];
  for (const sentence of sentences) {
    // Set whenever anything in this sentence is recognised, so a sentence that
    // only holds a vague phrase ("Need it ASAP!") is never added as Confirmed.
    let matched = false;
    const add = (category: PointCategory, quote: string, rationale = "") => {
      if (!quote) return;
      matched = true;
      if (modelPoints.some((point) => point.category === category && point.quotedSpan === quote)) return;
      modelPoints.push({
        // The point carries the client's own words, so the brief shows the fact
        // ("online ordering") rather than the heading ("Core functionality").
        point: rationale
          ? decisionChecklist.find((item) => item.category === category)?.title ?? sentence
          : capitalise(quote),
        category,
        label: rationale ? "Unclear" : "Confirmed",
        quotedSpan: quote,
        rationale,
      });
    };

    const goal = sentence.match(
      /\b(?:build|create|make|develop|design)\b[^.!?]*|\b(?:need|want|looking for|require)s?\s+(?:a|an|the|our|new)?\s*(?:website|web ?app|app|site|platform|portal|store|system|tool)\b[^.!?]*/i,
    )?.[0]?.trim();
    if (goal) add("goal", goal);

    const styleTerm = sentence.match(/\b(?:modern|simple|user[- ]friendly)\b/i)?.[0] ?? sentence.match(comparison)?.[0];
    if (styleTerm) add("style", styleTerm, clarifyFor("style", styleTerm) ?? designQuestion);
    else {
      const styleFact = sentence.match(/\b(?:brand guidelines|visual references|design system)\b[^.!?]*/i)?.[0];
      if (styleFact) add("style", styleFact);
    }

    const hasDate = Boolean(chrono.parseDate(sentence, new Date(), { forwardDate: true }));
    const dateQuote = sentence.match(/\b(?:by|before|on)\s+(?:\w+\s+){0,2}\d{1,2}(?:,?\s+\d{4})?|\b(?:deadline|due date|launch date)\s*[:is-]*\s*[^,.!?]+/i)?.[0];
    const vagueDeadline = vagueTerms.find(({ pattern }) => /quickly|asap/i.test(pattern.source) && pattern.test(sentence));
    if (dateQuote && hasDate) add("deadline", dateQuote);
    else if (vagueDeadline) add("deadline", sentence.match(vagueDeadline.pattern)?.[0] ?? "", vagueDeadline.question);

    const budgetQuote = sentence.match(/\b(?:budget|cost|price)\s*(?:is|of|:)?\s*(?:₹|rs\.?\s*)?[$₹]?[\d,.]+\s*[kK]?\b|\b(?:₹|\$)\s*[\d,.]+\s*[kK]?\b/i)?.[0];
    if (budgetQuote) {
      const hasCurrency = /₹|\$|\b(?:rs\.?|inr|usd)\b/i.test(budgetQuote);
      add("budget", budgetQuote, hasCurrency ? "" : "Currency and inclusions are not explicit.");
    }

    const scopeQuote = sentence.match(/\b\d+\s*(?:pages?|screens?|sections?)\b/i)?.[0];
    if (scopeQuote) add("scope", scopeQuote);
    const contentQuote = sentence.match(/\b(?:client|we|i|they)(?:['’]ll|\s+will|\s+can)\s+(?:provide|supply|write|send|share|give)\s+[^,.!?]+|\b(?:content|copy|text|photos?|images?)\s+(?:provided|supplied)\s+by\s+[^,.!?]+/i)?.[0];
    if (contentQuote) add("content", contentQuote);
    const platformQuote = sentence.match(/\b(?:website|web app|mobile app|ios|android|desktop|browser)\b/i)?.[0];
    if (platformQuote) add("platform", platformQuote);
    else {
      // "an app" on its own does not say web or mobile, so it stays Unclear.
      const bareApp = sentence.match(/\bapp\b/i)?.[0];
      if (bareApp) add("platform", bareApp, "Is this a website, a web app or a mobile app?");
    }
    const integrationQuote = sentence.match(/\b(?:payments?|pay|paying|checkout|stripe|razorpay|upi|integrations?)\b[^,.!?]*/i)?.[0];
    if (integrationQuote) add("integration", integrationQuote);
    const domainQuote = sentence.match(/\b(?:domain|hosting|hosted|server)\b[^,.!?]*/i)?.[0];
    if (domainQuote) add("domain", domainQuote);
    const acceptanceQuote = sentence.match(/\b(?:definition of done|acceptance criteria|success means|considered complete)\b[^,.!?]*/i)?.[0];
    if (acceptanceQuote) add("acceptance", acceptanceQuote);

    const featureMatches = sentence.match(/\b(?:online ordering|gallery|contact form|login|sign[- ]?up|register|registration|booking|search|dashboard|newsletter|donation|video lessons|checkout|chat|notifications?|reviews?)\b/gi) ?? [];
    for (const feature of featureMatches) add("feature", feature);
    if (!matched) {
      modelPoints.push({ point: sentence, category: "other", label: "Confirmed", quotedSpan: sentence, rationale: "" });
    }
  }

  const represented = new Set(modelPoints.map((point) => point.category));
  for (const decision of decisionChecklist) {
    if (!represented.has(decision.category)) {
      modelPoints.push({
        point: decision.title,
        category: decision.category,
        label: "Missing",
        quotedSpan: "",
        rationale: "Not mentioned in the request.",
      });
    }
  }

  const points = flagVagueTerms(verifyModelPoints(modelPoints, source));
  return {
    points,
    questions: buildQuestions(points),
    usedFallback: true,
    piiWarnings: detectPii(source),
  };
}

/** Unclear items quote the client back, so the question shows we read their message. */
function questionFor(point: BriefPoint, question: string): string {
  if (point.label !== "Unclear" || !point.quotedSpan) return question;
  const asked = point.category === "budget" && !vagueTerms.some(({ pattern }) => pattern.test(point.quotedSpan))
    ? "Which currency is that, and what should it include?"
    : point.category === "style" && !comparison.test(point.quotedSpan)
      ? designQuestion
      : question;
  return `You mentioned “${point.quotedSpan.replace(/[.!?]+$/, "")}”. ${asked}`;
}

export function buildQuestions(points: BriefPoint[]): ClientQuestion[] {
  return points
    .filter((point) => point.label === "Unclear" || point.label === "Missing")
    .map((point) => {
      const decision = decisionChecklist.find((item) => item.category === point.category);
      const vague = vagueTerms.find(({ pattern }) => pattern.test(point.quotedSpan));
      return {
        id: `question-${point.id}`,
        pointId: point.id,
        prompt: questionFor(point, vague?.question ?? decision?.question ?? `Could you clarify ${point.point.toLowerCase()}?`),
        whyWeAsk: whyFor(point.category),
        impact: impactFor(point.category),
      };
    })
    .sort((a, b) => ["high", "medium", "low"].indexOf(a.impact) - ["high", "medium", "low"].indexOf(b.impact))
    .slice(0, 7);
}

const reasons: Record<PointCategory, string> = {
  goal: "So every decision supports what you want the project to achieve.",
  deliverable: "So we agree on exactly what you will receive.",
  scope: "The number of pages is the biggest factor in time and cost.",
  feature: "So the first version includes what matters most to you.",
  style: "So the design matches the look you have in mind.",
  content: "Content is often what decides the launch date.",
  deadline: "So I can plan the work around your launch.",
  budget: "So the quote matches what you have in mind.",
  platform: "This decides how the project is built.",
  integration: "Payment setup affects both the cost and how orders work.",
  domain: "So it is clear who owns the domain and pays for renewals.",
  acceptance: "So we both know when the project is finished.",
  other: "So nothing is left to guesswork.",
};

function whyFor(category: PointCategory): string {
  return reasons[category];
}
