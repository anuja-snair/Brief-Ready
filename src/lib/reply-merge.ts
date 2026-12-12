import * as chrono from "chrono-node";
import { toAsciiDigits } from "./language";
import { flagVagueTerms } from "./rules";
import type { BriefPoint, PointCategory } from "./types";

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
  /** A tidy value for the brief when the quote spans a list, e.g. "Home, Menu, Contact". */
  value?: string;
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
  [/^(language|languages|website language|site language)$/i, "language"],
];

// Plain sentences must be specific to count. Vague words such as "modern" never confirm anything.
const plainMatchers: Partial<Record<PointCategory, RegExp>> = {
  scope: /\b\d+\s*(?:pages?|screens?|sections?)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(?:pages?|screens?|sections?)\b|\d+\s*(?:പേജ്|പേജുകൾ|സ്ക്രീൻ|സ്ക്രീനുകൾ|पेज|पन्ने|स्क्रीन|பக்கம்|பக்கங்கள்|ஸ்கிரீன்)/i,
  budget: /(?:₹|\$|€|£)\s?\d|\b\d[\d,.]*\s*(?:k|lakh|lakhs|rupees|inr|usd|dollars)\b|\b(?:rs\.?|rupees?|inr|usd|dollars?)\b[^.]{0,20}\d|\b\d{1,3}(?:,\d{2,3})+\b|\bbudget\b|രൂപ|रुपये|रुपए|रुपया|ரூபாய்/i,
  content: /\b(?:we|i|they|client)(?:['’]ll|\s+will|\s+can)\s+(?:provide|send|supply|write|share|give)\b|\b(?:content|copy|text|photos?|images?)\s+(?:will\s+be\s+)?(?:provided|supplied|sent|written)\b|(?:ഞങ്ങൾ|ഞാൻ)[^.।]{0,40}(?:തരാം|തരും|അയക്കാം|അയയ്ക്കാം|നൽകാം)|(?:हम|मैं)[^.।]{0,40}(?:देंगे|भेजेंगे|दूंगा|दूँगा|दूंगी|भेज देंगे)|(?:நாங்கள்|நான்)[^.]{0,40}(?:தருவோம்|அனுப்புவோம்|தருகிறேன்|தருகிறோம்|கொடுப்போம்)/i,
  platform: /\b(?:website|web app|mobile app|ios|android|browser|responsive)\b|ആൻഡ്രോയിഡ്|ഐഫോൺ|വെബ്സൈറ്റ്|മൊബൈൽ ആപ്പ്|एंड्रॉइड|एंड्रॉयड|आईफोन|वेबसाइट|मोबाइल ऐप|ஆண்ட்ராய்டு|ஐபோன்|இணையதளம்|மொபைல்/i,
  integration: /\b(?:payments?|pay|stripe|razorpay|upi|checkout|integrat\w*|cash on (?:delivery|pickup))\b|പേയ്മെന്റ്|പേയ്‌മെന്റ്|പണം അടയ്ക്ക|पेमेंट|भुगतान|பேமெண்ட்|பணம் செலுத்த/i,
  domain: /\b(?:our|existing|own|we have|we['’]ll|we will|you can|please)\b[^.]{0,40}\b(?:domain|hosting)\b|\b(?:domain|hosting)\b[^.]{0,40}\b(?:handle|provide|set up|setup|own|existing|manage)\b|ഡൊമെയ്ൻ|ഡൊമൈൻ|ഹോസ്റ്റിംഗ്|डोमेन|होस्टिंग|டொமைன்|ஹோஸ்டிங்/i,
  acceptance: /\b(?:definition of done|considered (?:complete|done|finished)|sign[- ]?off|done when|complete when|finished when|acceptance)\b/i,
  style: /\b(?:brand colou?rs?|our logo|brand guidelines?|style guide|looks? like|similar to|inspired by|design references?|colou?rs?|colou?r (?:scheme|theme|palette)s?|themes?|shades|palette|fonts?|look and feel|layout)\b|നിറങ്ങൾ|നിറം|रंग|டிசைன்[^.]{0,30}(?:நிற|எளிமை)|நிறம்|நிறங்கள்|ഡിസൈൻ[^.]{0,40}(?:നിറ|ലളിത)|डिज़ाइन[^.।]{0,30}(?:रंग|सिंपल|सादा)/i,
  feature: /\b(?:login|sign[- ]?up|register|registration|gallery|ordering|order online|search|dashboard|booking|reviews?|cart|newsletter)\b|ലോഗിൻ|ബുക്കിംഗ്|लॉगिन|बुकिंग|லாகின்|புக்கிங்/i,
  goal: /\b(?:goal|purpose|aim)\b/i,
  // "A finished website where people can book and pay" names what is delivered, even though it mentions paying.
  deliverable: /\b(?:deliverables?|hand ?over|source code|design files|documentation|training)\b|^\s*(?:an?|the|one)\s+(?:(?:finished|working|complete|completed|live|fully working|ready|responsive|simple|new)\s+)*(?:website|web ?app|mobile app|app|site|online store|store|portal)\b/i,
  language: /\b(?:english|hindi|malayalam|tamil|bilingual)\b|अंग्रेज़ी|अंग्रेजी|हिंदी|हिन्दी|ഇംഗ്ലീഷ|മലയാള|ஆங்கிலம்|தமிழ்|தமிழில்/i,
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

const numberedLine = /^\s*([0-9\u0966-\u096F\u0D66-\u0D6F\u0BE6-\u0BEF]{1,2})[.)]\s+(.+)$/;
const bulletLine = /^\s*[-*•]\s+\S/;

/**
 * Splits a reply into clauses, keeping each quote an exact substring of the reply.
 * An answer that continues as a list ("3. These pages:" then "- Home", "- Menu") is kept
 * as one clause, so no item of the list is lost.
 */
export function parseReply(reply: string): Clause[] {
  const clauses: Clause[] = [];
  const lines: { raw: string; start: number }[] = [];
  let offset = 0;
  for (const raw of reply.split("\n")) {
    lines.push({ raw, start: offset });
    offset += raw.length + 1;
  }
  const isLabelledLine = (raw: string) => {
    const match = raw.replace(/^\s*(?:[-*•]\s+)/, "").match(/^\s*(?:\*\*|__)?([A-Za-z][A-Za-z /&-]{0,30}?)(?:\*\*|__)?\s*:/);
    return Boolean(match && labelFor(match[1]));
  };

  for (let index = 0; index < lines.length; index += 1) {
    const { raw, start } = lines[index];
    if (!raw.trim()) continue;
    let line = raw.replace(/^\s*(?:[-*•]\s+)/, "");
    let number: number | undefined;
    let label: PointCategory | undefined;

    // Numbers may be written in Hindi, Malayalam or Tamil digits too ("१. …").
    const numbered = line.match(numberedLine);
    if (numbered) { number = Number(toAsciiDigits(numbered[1])); line = numbered[2]; }

    const labelled = line.match(/^\s*(?:\*\*|__)?([A-Za-z][A-Za-z /&-]{0,30}?)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.+)$/);
    if (labelled && labelFor(labelled[1])) { label = labelFor(labelled[1]); line = labelled[2]; }
    // A label on its own line ("Pages:") with the answer below it.
    const labelOnly = !label ? line.match(/^\s*(?:\*\*|__)?([A-Za-z][A-Za-z /&-]{0,30}?)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*$/) : null;
    if (labelOnly && labelFor(labelOnly[1])) { label = labelFor(labelOnly[1]); line = ""; }

    // A numbered or labelled answer that introduces a list ("These pages:") keeps the list with it.
    // A full sentence followed by a bullet is a separate point, so it is not joined.
    if ((number !== undefined || label) && (/[:：]\s*$/.test(line.trim()) || !line.trim())) {
      const header = line.trim();
      const items: { raw: string; start: number }[] = [];
      let next = index + 1;
      while (next < lines.length) {
        const candidate = lines[next].raw;
        if (!candidate.trim()) {
          const following = lines.slice(next + 1).find((item) => item.raw.trim());
          if (following && bulletLine.test(following.raw)) { next += 1; continue; }
          break;
        }
        if (numberedLine.test(candidate) || isLabelledLine(candidate)) break;
        items.push(lines[next]);
        next += 1;
      }
      if (items.length) {
        const first = items[0];
        const contentStart = header
          ? start + raw.length - line.length + (line.length - line.trimStart().length)
          : first.start + (first.raw.length - first.raw.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, "").length);
        const last = items[items.length - 1];
        const quote = reply.slice(contentStart, last.start + last.raw.trimEnd().length);
        const listed = items.map((item) => item.raw.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, "").trim().replace(/[.,;]+$/, "")).filter(Boolean);
        const lead = header.replace(/\*\*|__/g, "").replace(/[:：]\s*$/, "").trim();
        // The lead-in ("I need these pages") is a heading for the list, so the value is the list itself.
        const value = listed.join(", ") || lead;
        clauses.push({ quote: reply.includes(quote) ? quote : header, label, number, value });
        index = next - 1;
        continue;
      }
    }

    const sentences = line.match(/[^.!?।]+(?:[.!?।]+|$)/g)?.map((item) => item.replace(/\*\*|__/g, "").trim()).filter(Boolean) ?? [];
    for (const sentence of sentences) {
      // Markup was removed, so fall back to the raw text if the cleaned sentence is not verbatim.
      const quote = reply.includes(sentence) ? sentence : line.trim();
      clauses.push({ quote, label, number });
    }
  }
  return clauses;
}

// Month names in Hindi, Malayalam and Tamil, so "ജനുവരി 31" is read as a date.
const nativeMonths: [RegExp, string][] = [
  [/जनवरी|ജനുവരി|ஜனவரி/g, "January"], [/फ़रवरी|फरवरी|ഫെബ്രുവരി|பிப்ரவரி/g, "February"], [/मार्च|മാർച്ച്|மார்ச்/g, "March"],
  [/अप्रैल|ഏപ്രിൽ|ஏப்ரல்/g, "April"], [/(?<![\p{L}\p{M}])(?:मई|മേയ്|മെയ്|மே)(?![\p{L}\p{M}])/gu, "May"], [/जून|ജൂൺ|ஜூன்/g, "June"],
  [/जुलाई|ജൂലൈ|ஜூலை/g, "July"], [/अगस्त|ഓഗസ്റ്റ്|ആഗസ്റ്റ്|ஆகஸ்ட்/g, "August"], [/सितंबर|सितम्बर|സെപ്റ്റംബർ|செப்டம்பர்/g, "September"],
  [/अक्टूबर|ഒക്ടോബർ|அக்டோபர்/g, "October"], [/नवंबर|नवम्बर|നവംബർ|நவம்பர்/g, "November"], [/दिसंबर|दिसम्बर|ഡിസംബർ|டிசம்பர்/g, "December"],
];

/** Dates written in an Indian language, in a form the date reader understands: "ജനുവരി ൩൧" → "January 31". */
export function withEnglishDates(text: string): string {
  return nativeMonths.reduce((result, [pattern, month]) => result.replace(pattern, ` ${month} `), toAsciiDigits(text))
    .replace(/(\d)-(?=[^\d\s])/g, "$1 ");
}

// "now" or a bare "5" are not deadlines; a month, a day name or a span of days or weeks is.
const dateWords = /january|february|march|april|\bmay\b|june|july|august|september|october|november|december|\b(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b|\d{1,2}[/-]\d{1,2}|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|\bweeks?\b|\bdays?\b|\bmonths?\b/i;

function readsAsDate(text: string): boolean {
  const english = withEnglishDates(text);
  return chrono.parse(english, new Date(), { forwardDate: true }).some((found) => dateWords.test(found.text)) || /\b\d+\s*(?:days?|weeks?|months?)\b/i.test(english)
    || /\d+\s*(?:दिन|हफ्ते|हफ़्ते|सप्ताह|महीने|ദിവസം|ദിവസത്തിനുള്ളിൽ|ആഴ്ച|മാസം|நாள்|நாட்கள்|வாரம்|மாதம்)/.test(english);
}

function plainMatch(category: PointCategory, text: string): boolean {
  if (category === "deadline") return readsAsDate(text);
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
    return /\b(?:cream|brown|beige|white|black|blue|navy|green|red|pink|pastel|gold|orange|purple|grey|gray|yellow|maroon|teal|colou?rs?|palette|shades?|fonts?|typeface|logo|brand|theme)\b|https?:\/\/|www\.|\b[A-Z][\w-]+\.(?:com|in|co)\b/i.test(quote)
      // Colours and "colour", "logo", "like … website" in Hindi, Malayalam and Tamil.
      || /रंग|सफ़ेद|सफेद|भूरा|भूरे|काला|नीला|हरा|लाल|गुलाबी|क्रीम|लोगो|जैसे .{1,40}वेबसाइट|നിറ|വെള്ള|തവിട്ട്|കറുപ്പ്|നീല|പച്ച|ചുവപ്പ്|പിങ്ക്|ലോഗോ|போல|நிறம்|வெள்ளை|பழுப்பு|கருப்பு|நீலம்|பச்சை|சிவப்பு|லோகோ/.test(quote);
  }
  if (category === "deadline") return readsAsDate(quote);
  if (category === "budget") return /(?:₹|\$|€|£)\s?\d|\b\d[\d,.]*\s*(?:k|lakh|lakhs|rupees|inr|usd|dollars)?\b/i.test(toAsciiDigits(quote));
  // Elsewhere, anything more than a few words is treated as a real answer.
  return quote.split(/\s+/).filter(Boolean).length >= 4;
}

// Answers specific enough to show which question they belong to, whatever number the client wrote.
const telltale: PointCategory[] = ["deadline", "budget", "scope", "content", "integration", "domain", "language"];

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

/**
 * The client's whole answer under one number for this item: "4. Yes, a must. Through Razorpay."
 * is one answer, not just its first sentence.
 */
function numberedAnswer(clauses: (Clause & { target?: PointCategory })[], category: PointCategory, reply: string): Clause | undefined {
  const first = clauses.find((item) => item.number !== undefined && item.target === category);
  if (!first) return undefined;
  const same = clauses.filter((item) => item.number === first.number && item.target === category);
  if (same.length < 2 || first.value) return first;
  const start = reply.indexOf(same[0].quote);
  const lastQuote = same[same.length - 1].quote;
  const end = reply.indexOf(lastQuote, start) + lastQuote.length;
  return start >= 0 && end > start ? { ...first, quote: reply.slice(start, end) } : first;
}

// "We now need 8 pages instead of 5", "Actually, no online payments": a change to something already agreed.
const changeMarker = /\b(?:instead|change[ds]?|changing|now\s+(?:we\s+)?(?:need|want)|actually|rather than|update[ds]?|revised?|no longer|any\s?more|on second thought)\b|के बजाय|की जगह|बदल|പകരം|മാറ്റ|ഇനി|பதிலாக|மாற்ற|இப்போது/i;

export function mergeClientReply(points: BriefPoint[], reply: string, questionCategories: PointCategory[] = []): BriefPoint[] {
  const clauses = parseReply(reply).map((clause) => ({ ...clause, target: categoryForNumbered(clause, questionCategories) }));
  const updated = points.map((point) => {
    if (point.label === "Confirmed" && point.category !== "other") {
      // Only a clear change, specific enough to show which item it belongs to.
      const change = clauses.find((item) => item.number === undefined && changeMarker.test(item.quote)
        && (item.label === point.category || (item.label === undefined && plainMatch(point.category, item.quote))));
      if (!change || !reply.includes(change.quote) || change.quote === point.quotedSpan) return point;
      if (points.some((other) => other !== point && other.category === point.category && other.label !== "Confirmed")) return point;
      return {
        ...point,
        quotedSpan: change.quote,
        source: "client reply" as const,
        rationale: `Changed in the client's reply. Before: “${point.quotedSpan}”.`,
        verified: false,
        editedValue: change.value ?? change.quote,
      };
    }
    if (point.label !== "Missing" && point.label !== "Unclear") return point;
    const clause =
      numberedAnswer(clauses, point.category, reply)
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
      editedValue: clause.value ?? clause.quote,
    };
  });
  // Only answers with nothing concrete in them are sent back as vague.
  return updated.map((point, index) => {
    const answered = point !== points[index] && point.source === "client reply" && point.label === "Confirmed";
    return answered && hasConcreteDetail(point.category, point.quotedSpan) ? point : flagVagueTerms([point])[0];
  });
}
