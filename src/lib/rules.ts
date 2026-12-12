import * as chrono from "chrono-node";
import { impactFor, verifyModelPoints } from "./verify";
import { detectLanguage } from "./language";
import type {
  AnalysisResult,
  BriefPoint,
  ClientQuestion,
  ModelPoint,
  PointCategory,
} from "./types";

const comparison = /\b(?:looks?|feels?|something|exactly)\s+like\s+[^,.!?]+|\bsimilar\s+to\s+[^,.!?]+|\binspired\s+by\s+[^,.!?]+|\blike\s+(?:the\s+)?[A-Z][\w.'’-]+(?:\s+[A-Z][\w.'’-]+)*(?:\s+(?:app|site|website|store))?/;

// Hindi, Malayalam and Tamil words have no \b word boundaries in JavaScript, so those patterns match the word itself.
export const vagueTerms: { pattern: RegExp; question: string; kind?: "deadline" | "style" | "budget" }[] = [
  { pattern: /\bmodern\b/i, question: "Could you share 2-3 visual references for ‘modern’?" },
  { pattern: /\bquickly\b/i, question: "What date do you need this delivered by?" },
  { pattern: /\basap\b/i, question: "What is the exact deadline?" },
  { pattern: /\bsimple\b/i, question: "Which specific outcomes should the first version include?" },
  { pattern: /\buser[- ]friendly\b/i, question: "What should a user be able to do easily?" },
  // A comparison ("looks like the Zomato app", "similar to Airbnb", "like Airbnb"), not "we would like…".
  { pattern: comparison, question: "Which parts of that reference should we use as inspiration?" },
  { pattern: /\b(?:soon|urgent(?:ly)?|fast)\b/i, question: "What date do you need this delivered by?" },
  // "Payment would be nice" is about whether it's needed, not about the look.
  { pattern: /\b(?:would|will|could)\s+be\s+(?:nice|good|great|helpful|a plus)\b|\bnice[- ]to[- ]have\b|\boptional\b/i, question: "Is this a must-have for the first version, or optional?" },
  { pattern: /\b(?:clean|sleek|(?<!be\s)nice(?![- ]to[- ]have)|attractive|beautiful|professional)\b/i, question: "Could you share 2-3 references that show the look you want?" },
  // "Next month" gives no date to plan or quote against. Not when a day is given too ("by 15th next month").
  { pattern: /^(?![\s\S]*[0-9०-९൦-൯௦-௯])[\s\S]*?(?:\bnext\s+(?:month|week)\b|\bagle\s+(?:mahine|hafte)\b|अगले\s+(?:महीने|हफ्ते|हफ़्ते|सप्ताह)|അടുത്ത\s+(?:മാസം|ആഴ്ച)|அடுத்த\s+(?:மாதம்|வாரம்))/i, question: "What exact date do you need this delivered by?", kind: "deadline" },
  { pattern: /\b(?:cheap|affordable|low[- ]cost)\b/i, question: "What budget range should we plan for?" },
  { pattern: /\b(?:easy to use|intuitive)\b/i, question: "What should a user be able to do easily?" },
  // Hinglish
  { pattern: /\bjaldi(?:\s+se)?\b|\bturant\b|\bfatafat\b/i, question: "What date do you need this delivered by?", kind: "deadline" },
  { pattern: /\b(?:simple|accha|achha|acha|badhiya|mast|sundar|modern)\s+(?:sa|si|type)\b/i, question: "Could you share 2-3 references that show the look you want?", kind: "style" },
  { pattern: /\bsast[aie]\b|\bkam\s+(?:budget|paise|kharche)\b/i, question: "What budget range should we plan for?", kind: "budget" },
  // Hindi
  { pattern: /जल्दी|जल्द|फटाफट|तुरंत/, question: "What date do you need this delivered by?", kind: "deadline" },
  { pattern: /मॉडर्न|आधुनिक|सिंपल|अच्छा सा|बढ़िया|सुंदर सा/, question: "Could you share 2-3 references that show the look you want?", kind: "style" },
  { pattern: /सस्ता|सस्ते|कम बजट|कम खर्च/, question: "What budget range should we plan for?", kind: "budget" },
  // Malayalam
  { pattern: /പെട്ടെന്ന്|വേഗം|എത്രയും വേഗം|ഉടനെ/, question: "What date do you need this delivered by?", kind: "deadline" },
  { pattern: /മോഡേൺ|സിമ്പിൾ|അടിപൊളി|നല്ല ഭംഗിയുള്ള/, question: "Could you share 2-3 references that show the look you want?", kind: "style" },
  { pattern: /കുറഞ്ഞ ചെലവിൽ|കുറഞ്ഞ ബജറ്റിൽ/, question: "What budget range should we plan for?", kind: "budget" },
  // Tamil
  { pattern: /சீக்கிரம்|விரைவில்|உடனே|உடனடியாக/, question: "What date do you need this delivered by?", kind: "deadline" },
  { pattern: /மாடர்ன்|சிம்பிள்|அழகான|நல்லா இருக்கணும்/, question: "Could you share 2-3 references that show the look you want?", kind: "style" },
  { pattern: /குறைந்த செலவில்|மலிவான|குறைந்த பட்ஜெட்/, question: "What budget range should we plan for?", kind: "budget" },
];

// Currency in any of the supported languages.
const currency = /₹|\$|€|£|\b(?:rs\.?|inr|usd|eur|gbp|rupees?|rupaye|rupay[ae]?|dollars?)\b|रुपये|रुपए|रुपया|रू\.?|രൂപ|ரூபாய்|ரூ\./i;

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
// A vague phrase about the look ("design should be simple and beautiful") belongs to Design,
// whichever item the AI filed it under, so the client is asked for examples, not for features.
const aboutDesign = /\b(?:design|look|looks|style|theme|colou?rs?)\b|डिज़ाइन|डिजाइन|लुक|ഡിസൈൻ|ലുക്ക്|டிசைன்|வடிவமைப்பு|லுக்/i;

export function flagVagueTerms(points: BriefPoint[]): BriefPoint[] {
  return points.map((original) => {
    const misfiled = ["feature", "deliverable", "scope", "other"].includes(original.category)
      && original.label !== "Missing" && aboutDesign.test(original.quotedSpan)
      && vagueTerms.some(({ pattern }) => pattern.test(original.quotedSpan));
    const point = misfiled ? { ...original, category: "style" as const, point: "Design references", editedValue: original.editedValue === original.point ? "Design references" : original.editedValue } : original;
    // The goal sentence often carries vague words ("a modern website for my bakery")
    // while still stating the goal clearly; those words get their own style or
    // deadline points, so the goal itself stays Confirmed.
    if (point.label !== "Confirmed" || point.category === "goal") return point;
    const question = clarifyFor(point.category, point.quotedSpan);
    if (question) return { ...point, label: "Unclear", rationale: question };
    // "Budget 20k" names an amount but not the currency or what it covers.
    if (point.category === "budget" && !currency.test(point.quotedSpan)) {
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
  { category: "language", title: "Website language", question: "Which language should the website be in: English, your language, or both?" },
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

// "website in English and Malayalam", "bilingual", "हिंदी में", "മലയാളത്തിലും", "தமிழில்"
const languageNames = "english|hindi|malayalam|tamil";
const statedLanguage = new RegExp([
  `\\b(?:in|both)\\s+(?:${languageNames})(?:\\s+(?:and|&)\\s+(?:${languageNames}))?\\b`,
  `\\b(?:${languageNames})\\s+(?:and|&)\\s+(?:${languageNames})\\b`,
  "\\b(?:bilingual|multilingual|two languages)\\b",
  "(?:हिंदी|हिन्दी|अंग्रेज़ी|अंग्रेजी)(?:\\s+(?:और|या)\\s+(?:हिंदी|हिन्दी|अंग्रेज़ी|अंग्रेजी))?\\s+में",
  "(?:ഇംഗ്ലീഷിലും\\s+)?മലയാളത്തിലും(?:\\s+ഇംഗ്ലീഷിലും)?|(?:ഇംഗ്ലീഷിൽ|മലയാളത്തിൽ)",
  "(?:ஆங்கிலத்திலும்\\s+)?தமிழிலும்(?:\\s+ஆங்கிலத்திலும்)?|(?:ஆங்கிலத்தில்|தமிழில்)",
].join("|"), "i");

/**
 * The language the client's website should be in. Stated in the request: Confirmed with
 * their words. Not stated, by a client writing in an Indian language: Missing, so they are
 * asked. An English request that says nothing is not asked about.
 */
export function websiteLanguagePoint(source: string): ModelPoint | null {
  const stated = source.match(statedLanguage)?.[0];
  if (stated) return { point: capitalise(stated), category: "language", label: "Confirmed", quotedSpan: stated, rationale: "" };
  if (detectLanguage(source) === "en") return null;
  return { point: "Website language", category: "language", label: "Missing", quotedSpan: "", rationale: "Not mentioned in the request." };
}

export function rulesOnlyAnalysis(source: string): AnalysisResult {
  const sentences = source.match(/[^.!?।\n]+(?:[.!?।]+|$)/g)?.map((item) => item.trim()).filter(Boolean) ?? [];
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
      /\b(?:build|create|make|develop)\b[^.!?]*|\bdesign\s+(?:a|an|the|my|our|me)\b[^.!?]*|\b(?:need|want|looking for|require)s?\s+(?:a|an|the|our|new)?\s*(?:website|web ?app|app|site|platform|portal|store|system|tool)\b[^.!?]*/i,
    )?.[0]?.replace(/,?\s+(?:but|though|however)\b[\s\S]*$/i, "").replace(/[,;]\s*$/, "").trim();
    if (goal) add("goal", goal);

    const localStyle = vagueTerms.find(({ kind, pattern }) => kind === "style" && pattern.test(sentence));
    const styleTerm = sentence.match(/\b(?:modern|simple|user[- ]friendly)\b/i)?.[0] ?? sentence.match(comparison)?.[0] ?? (localStyle ? sentence.match(localStyle.pattern)?.[0] : undefined);
    if (styleTerm) add("style", styleTerm, clarifyFor("style", styleTerm) ?? designQuestion);
    else {
      const styleFact = sentence.match(/\b(?:brand guidelines|visual references|design system)\b[^.!?]*/i)?.[0];
      if (styleFact) add("style", styleFact);
    }

    const hasDate = Boolean(chrono.parseDate(sentence, new Date(), { forwardDate: true }));
    // The whole date as the client wrote it: "by 20 January", not "by 20".
    const parsedDate = chrono.parse(sentence, new Date(), { forwardDate: true }).find((item) => /\d|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec/i.test(item.text));
    const leadIn = parsedDate ? sentence.slice(0, parsedDate.index).match(/\b(?:by|before|on|until|till|latest by|no later than)\s+(?:the\s+)?$/i)?.[0] ?? "" : "";
    const dateQuote = parsedDate
      ? sentence.slice(parsedDate.index - leadIn.length, parsedDate.index + parsedDate.text.length).trim()
      : sentence.match(/\b(?:deadline|due date|launch date)\s*[:is-]*\s*[^,.!?]+/i)?.[0];
    const vagueDeadline = vagueTerms.find(({ pattern, kind }) => (kind === "deadline" || /quickly|asap/i.test(pattern.source)) && pattern.test(sentence));
    if (dateQuote && hasDate) add("deadline", dateQuote);
    else if (vagueDeadline) add("deadline", sentence.match(vagueDeadline.pattern)?.[0] ?? "", vagueDeadline.question);

    const budgetQuote = sentence.match(/\b(?:budget|cost|price)\s*(?:is|of|:)?\s*(?:around|about|approx\.?|roughly|lagbhag|kareeb|max(?:imum)?)?\s*(?:₹|rs\.?\s*)?[$₹]?\d[\d,.]*\s*[kK]?\b(?:\s*(?:rupees?|rs\.?|inr|usd|dollars?|lakhs?))?|\b(?:₹|\$)\s*[\d,.]+\s*[kK]?\b/i)?.[0]?.trim()
      // "बजट 20 हज़ार", "ബജറ്റ് 20000 രൂപ", "பட்ஜெட் 15k", "budget 15k hai"
      ?? sentence.match(/(?:बजट|ബജറ്റ്|பட்ஜெட்)\s*[^\d\n]{0,15}[\d,.]+\s*(?:k|K|ह(?:\u095B|\u091C\u093C?)ार|ആയിരം|ஆயிரம்)?\s*(?:रुपये|रुपए|രൂപ|ரூபாய்)?/)?.[0]
      ?? sentence.match(/(?:₹|रू\.?|ரூ\.)\s*[\d,.]+|[\d,.]+\s*(?:ह(?:\u095B|\u091C\u093C?)ार|ആയിരം|ஆயிரம்)?\s*(?:रुपये|रुपए|രൂപ|ரூபாய்)/)?.[0];
    if (budgetQuote) {
      const hasCurrency = currency.test(budgetQuote);
      add("budget", budgetQuote, hasCurrency ? "" : "Currency and inclusions are not explicit.");
    }

    const scopeQuote = sentence.match(/\b\d+\s*(?:pages?|screens?|sections?)\b/i)?.[0];
    if (scopeQuote) add("scope", scopeQuote);
    const contentQuote = sentence.match(/\b(?:client|we|i|they)(?:['’]ll|\s+will|\s+can)\s+(?:provide|supply|write|send|share|give)\s+[^,.!?]+|\b(?:content|copy|text|photos?|images?)\s+(?:provided|supplied)\s+by\s+[^,.!?]+/i)?.[0];
    if (contentQuote) add("content", contentQuote);
    const platformQuote = sentence.match(/\b(?:website|web app|mobile app|ios|android|desktop|browser)\b/i)?.[0]
      ?? sentence.match(/(?:एंड्रॉइड|एंड्रॉयड|ആൻഡ്രോയിഡ്|ஆண்ட்ராய்டு|मोबाइल|മൊബൈൽ|மொபைல்)\s*(?:ऐप|ആപ്പ്|ஆப்|செயலி)?|वेबसाइट|വെബ്സൈറ്റ്|இணையதளம்|வெப்சைட்|இணைய தளம்/)?.[0]?.trim();
    if (platformQuote) add("platform", platformQuote);
    else {
      // "an app" on its own does not say web or mobile, so it stays Unclear.
      const bareApp = sentence.match(/\bapp\b/i)?.[0] ?? sentence.match(/ऐप|ആപ്പ്|ஆப்/)?.[0];
      if (bareApp) add("platform", bareApp, "Is this a website, a web app or a mobile app?");
    }
    // A few words before too: "with online payments" and "don't want online payments" are different statements.
    const integrationQuote = sentence.match(/(?:\b(?:don['’]?t|do not|no|not|without|with)\s+(?:[\w'’]+\s+){0,2})?\b(?:payments?|pay|paying|checkout|stripe|razorpay|upi|integrations?)\b[^,.!?]*/i)?.[0]?.trim();
    if (integrationQuote) add("integration", integrationQuote);
    const domainQuote = sentence.match(/\b(?:domain|hosting|hosted|server)\b[^,.!?]*/i)?.[0];
    if (domainQuote) add("domain", domainQuote);
    const acceptanceQuote = sentence.match(/\b(?:definition of done|acceptance criteria|success means|considered complete)\b[^,.!?]*/i)?.[0];
    if (acceptanceQuote) add("acceptance", acceptanceQuote);

    // "…, but no mobile app for now": something left out, inside a longer sentence.
    if (matched) {
      for (const found of sentence.matchAll(/\b(?:no|without)\s+(?!(?:online\s+)?pay)[a-z][^,.!?]*/gi)) {
        if (!unsure.test(found[0])) modelPoints.push({ point: capitalise(found[0].trim()), category: "exclusion", label: "Confirmed", quotedSpan: found[0].trim(), rationale: "" });
      }
    }
        const featureMatches = sentence.match(/\b(?:online ordering|gallery|contact form|login|sign[- ]?up|register|registration|booking|search|dashboard|newsletter|donation|video lessons|checkout|chat|notifications?|reviews?)\b/gi) ?? [];
    for (const feature of featureMatches) add("feature", feature);
    if (!matched) {
      // "No blog needed." is something left out, and the brief should say so.
      const left = negation.test(sentence) && !unsure.test(sentence);
      modelPoints.push({ point: left ? sentence.replace(/[.!?।]+$/, "") : sentence, category: left ? "exclusion" : "other", label: "Confirmed", quotedSpan: sentence, rationale: "" });
    }
  }

  const languagePoint = websiteLanguagePoint(source);
  if (languagePoint && !modelPoints.some((point) => point.category === "language")) modelPoints.push(languagePoint);

  const represented = new Set(modelPoints.map((point) => point.category));
  for (const decision of decisionChecklist) {
    if (decision.category === "language") continue;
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

  const points = applyNegations(flagVagueTerms(verifyModelPoints(modelPoints, source)), source);
  return {
    points,
    questions: buildQuestions(points),
    usedFallback: true,
    piiWarnings: detectPii(source),
  };
}

// "No", "don't want", "not needed", "nahi chahiye", "नहीं चाहिए", "വേണ്ട", "வேண்டாம்"…
const negation = /\b(?:no|not|don['’]?t|do not|doesn['’]?t|does not|won['’]?t|will not|without|never|except|excluding|skip|nahi|nahin|mat)\b|नहीं|नही|मत|बिना|വേണ്ട|ആവശ്യമില്ല|ഇല്ലാതെ|வேண்டாம்|தேவையில்லை|இல்லாமல்/i;
// "Not sure if we need payments" is undecided, not a "no".
const unsure = /\bnot sure\b|\bmaybe\b|\bmight\b|\bundecided\b|\bnot (?:yet )?decided\b|\bpata nahi\b|पता नहीं|തീരുമാനിച്ചിട്ടില്ല|அறியவில்லை|தெரியவில்லை/i;

/** The part of the sentence a quote sits in: commas, semicolons and "but" end it. */
function clauseAround(source: string, quote: string): { text: string; start: number } | undefined {
  const at = source.indexOf(quote);
  if (at < 0) return undefined;
  const before = source.slice(0, at);
  const breaks = [...before.matchAll(/[.!?।\n,;]|\bbut\b|\bthough\b|\bhowever\b|\bactually\b/gi)];
  const last = breaks[breaks.length - 1];
  const start = last ? last.index! + last[0].length : 0;
  const after = source.slice(at + quote.length).search(/[.!?।\n,;]|\bbut\b|\bthough\b|\bhowever\b/i);
  const end = after < 0 ? source.length : at + quote.length + after;
  const raw = source.slice(start, end);
  const lead = raw.length - raw.trimStart().length;
  return { text: raw.trim(), start: start + lead };
}

const sameThing = (a: string, b: string) => {
  const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
  const x = words(a);
  return [...words(b)].some((word) => x.has(word) || [...x].some((other) => other.startsWith(word.slice(0, 5)) && word.length >= 5));
};

/**
 * Finds what the client said they do NOT want. "No online payments please" is not a request for
 * payments: it answers the payments question with "not needed". "Online payments … actually I
 * don't want online payments" contradicts itself, so the client is asked which is right.
 */
export function applyNegations(points: BriefPoint[], source: string): BriefPoint[] {
  const text = source.normalize("NFC");
  const checked = ["integration", "feature", "platform", "deliverable"];
  const isNegated = (point: BriefPoint) => {
    if (point.label !== "Confirmed" || point.source !== "request" || !point.quotedSpan || !checked.includes(point.category)) return undefined;
    const clause = clauseAround(text, point.quotedSpan);
    if (!clause || unsure.test(clause.text) || !negation.test(clause.text)) return undefined;
    return clause;
  };
  const negatives = new Map(points.map((point) => [point, isNegated(point)] as const).filter((entry): entry is [BriefPoint, { text: string; start: number }] => Boolean(entry[1])));
  if (!negatives.size) return points;
  const dropped = new Set<BriefPoint>();
  const result: BriefPoint[] = [];
  for (const point of points) {
    const clause = negatives.get(point);
    if (!clause) { result.push(point); continue; }
    // The same thing asked for elsewhere in the request: a contradiction to ask about.
    const candidates = points.filter((other) => other !== point && !negatives.has(other) && other.label === "Confirmed" && other.source === "request"
      && (other.category === point.category || other.category === "goal") && other.quotedSpan && sameThing(other.quotedSpan, clause.text)
      && !(clauseAround(text, other.quotedSpan)?.text === clause.text));
    const opposite = candidates.find((other) => other.category === point.category) ?? candidates[0];
    if (opposite) {
      if (opposite.category === point.category) dropped.add(opposite);
      result.push({
        ...point,
        label: "Unclear",
        quotedSpan: clause.text,
        // The whole statement, so the client sees exactly what they said: "I'd like online payments".
        conflictsWith: opposite.category === point.category ? clauseAround(text, opposite.quotedSpan)?.text ?? opposite.quotedSpan : opposite.quotedSpan,
        rationale: "The request asks for this and also says it isn't wanted.",
        editedValue: decisionChecklist.find((item) => item.category === point.category)?.title ?? point.point,
      });
      continue;
    }
    // A clear "no": for payments that decides the question; anything else is listed as not included.
    const decided = point.category === "integration";
    result.push({
      ...point,
      category: decided ? point.category : "exclusion",
      quotedSpan: clause.text,
      point: capitalise(clause.text),
      editedValue: capitalise(clause.text),
      rationale: "The client said this is not wanted.",
    });
  }
  // One question per contradiction, and no stale positives left behind.
  const seen = new Set<string>();
  return result.filter((point) => !dropped.has(point)).filter((point) => {
    const key = `${point.category}|${point.quotedSpan}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Unclear items quote the client back, so the question shows we read their message. */
function questionFor(point: BriefPoint, question: string): string {
  if (point.label !== "Unclear" || !point.quotedSpan) return question;
  if (point.conflictsWith) return `You mentioned “${point.conflictsWith.replace(/[.!?।]+$/, "")}” and also “${point.quotedSpan.replace(/[.!?।]+$/, "")}”. Which one is right?`;
  if (point.needsMeaning) return `You wrote “${point.quotedSpan.replace(/[.!?।]+$/, "")}”. Could you tell me a bit more about what you mean?`;
  const asked = point.category === "budget" && !vagueTerms.some(({ pattern }) => pattern.test(point.quotedSpan))
    ? "Which currency is that, and what should it include?"
    : point.category === "style" && !comparison.test(point.quotedSpan)
      ? designQuestion
      : question;
  return `You mentioned “${point.quotedSpan.replace(/[.!?।]+$/, "")}”. ${asked}`;
}

/** Two items quoting the same words ("Online payment would be nice", "payment would be nice") need one question, not two. */
function sameWords(a: string, b: string): boolean {
  const norm = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const [x, y] = [norm(a), norm(b)];
  return Boolean(x && y) && (x.includes(y) || y.includes(x));
}

export function buildQuestions(points: BriefPoint[]): ClientQuestion[] {
  const asked: BriefPoint[] = [];
  return points
    .filter((point) => point.label === "Unclear" || point.label === "Missing")
    .filter((point) => {
      if (point.label === "Unclear" && asked.some((other) => sameWords(other.quotedSpan, point.quotedSpan))) return false;
      if (point.label === "Unclear") asked.push(point);
      return true;
    })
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
  language: "A site in two languages needs every page and its content twice.",
  exclusion: "So we agree on what is left out.",
  other: "So nothing is left to guesswork.",
};

function whyFor(category: PointCategory): string {
  return reasons[category];
}
