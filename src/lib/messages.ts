import { decisionChecklist } from "./rules";
import type { BriefPoint, ClientQuestion, PointCategory } from "./types";
import { forProduct, formatDateIn, languageName, localQuestion, needsEnglish, saidBackToClient, withoutBudgetWord, wording, type ClientLanguage } from "./language";

/** The brief is grouped the way a client reads a quote. */
export const briefSections: { title: string; categories: PointCategory[] }[] = [
  { title: "Scope", categories: ["goal", "deliverable", "scope", "feature", "platform", "language", "exclusion"] },
  { title: "Design and content", categories: ["style", "content"] },
  { title: "Timeline and budget", categories: ["deadline", "budget"] },
  { title: "Technical", categories: ["integration", "domain"] },
  { title: "Definition of done", categories: ["acceptance"] },
];

export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatDate(date = new Date()): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function titleOf(category: PointCategory): string {
  if (category === "exclusion") return "Not included";
  return decisionChecklist.find((item) => item.category === category)?.title ?? capitalise(category);
}

const valueOf = (point: BriefPoint) => capitalise((point.editedValue || point.point).trim().replace(/[.]+$/, ""));

/**
 * Which words the agreed brief uses. In the client's language every item is in the client's
 * own words; in English, the client's words are shown translated by AI when a translation is
 * available, always with the original kept alongside.
 */
export interface BriefView {
  language: ClientLanguage;
  clientLanguage: ClientLanguage;
  translations?: Record<string, string>;
}

export interface BriefValue {
  text: string;
  /** The client's own words, when the text shown is a translation of them. */
  original?: string;
  /** The client's words could not be translated, so they are shown as written. */
  untranslated?: boolean;
}

const tidy = (text: string) => text.trim().replace(/[.!?।]+$/, "");
/** Translations are stored under the client's text without trailing punctuation. */
export const translationKey = tidy;

/** Website language is only part of a brief when it was asked about (see websiteLanguagePoint). */
export function hasDecision(points: BriefPoint[], category: PointCategory): boolean {
  // Website language and "not included" only appear when there is something to say.
  if (category === "language" || category === "exclusion") return points.some((point) => point.category === category);
  return true;
}

/**
 * Everything of the client's that the user may need in English to understand it:
 * each sentence of the request, each quote and each answer, when not already English.
 */
export function textsToShowInEnglish(points: BriefPoint[], requestText: string, translations: Record<string, string> = {}): string[] {
  const sentences = requestText.match(/[^.!?।\n]+[.!?।]*/g)?.map((sentence) => sentence.trim()) ?? [];
  const texts = [...sentences, ...points.flatMap((point) => [point.quotedSpan, point.editedValue])]
    .filter((text): text is string => Boolean(text && text.trim()))
    .map(tidy)
    .filter((text) => text.length <= 1000 && needsEnglish(text) && !translations[text]);
  return [...new Set(texts)];
}

const budgetless = (point: BriefPoint, text: string) => point.category === "budget" ? withoutBudgetWord(text) : text;

export function valueIn(point: BriefPoint, view?: BriefView): BriefValue {
  if (!view || (view.language === "en" && view.clientLanguage === "en")) return { text: valueOf(point) };
  if (view.language !== "en") {
    const words = point.source === "client reply" ? point.editedValue || point.quotedSpan
      : point.source === "request" ? point.quotedSpan || point.editedValue || point.point
        : point.editedValue || point.point;
    return { text: capitalise(budgetless(point, tidy(words))) };
  }
  const base = tidy(point.editedValue || point.point);
  if (!needsEnglish(base)) return { text: capitalise(budgetless(point, base)) };
  const translated = view.translations?.[base];
  return translated ? { text: capitalise(budgetless(point, tidy(translated))), original: base } : { text: base, untranslated: true };
}

/** Texts the English copy of a brief still needs translated. */
export function textsToTranslate(points: BriefPoint[], view: BriefView): string[] {
  if (view.language !== "en" || view.clientLanguage === "en") return [];
  const texts = points
    .filter((point) => point.label === "Confirmed" || point.label === "Assumed")
    .map((point) => tidy(point.editedValue || point.point))
    .filter((text) => needsEnglish(text) && !view.translations?.[text]);
  return [...new Set(texts)];
}

export function entriesFor(points: BriefPoint[], category: PointCategory, includeAssumed = true, view?: BriefView): BriefValue[] {
  return points
    .filter((point) => point.category === category && (point.label === "Confirmed" || (includeAssumed && point.label === "Assumed")))
    .map((point) => valueIn(point, view));
}

/** Stated (and, for the agreed brief, verified-suggestion) values for one item. */
export function valuesFor(points: BriefPoint[], category: PointCategory, includeAssumed = true, view?: BriefView): string[] {
  return entriesFor(points, category, includeAssumed, view).map((entry) => entry.text);
}

/** "Website for my bakery with online ordering and a gallery" style summary lines of what is already stated. */
function understoodSoFar(points: BriefPoint[]): string[] {
  return decisionChecklist
    .map((item) => ({ title: item.title, values: valuesFor(points, item.category, false) }))
    .filter((item) => item.values.length)
    .map((item) => `${item.title}: ${item.values.join(", ")}`);
}

/**
 * The client's questions in their own language. Fixed wording only, with the client's
 * own words quoted back, so nothing is machine-translated or guessed.
 */
function localQuestionsMessage(points: BriefPoint[], questions: ClientQuestion[], format: "whatsapp" | "email", language: Exclude<ClientLanguage, "en">): string {
  const words = wording[language];
  const known = decisionChecklist
    .map((item) => ({
      title: words.titles[item.category] ?? item.title,
      values: points
        .filter((point) => point.category === item.category && point.label === "Confirmed")
        // What the client actually wrote rather than the English summary; a listed answer as a tidy list.
        .map((point) => saidBackToClient(valueIn(point, { language, clientLanguage: language }).text)),
    }))
    .filter((item) => item.values.length)
    .map((item) => `${item.title}: ${item.values.join(", ")}`);
  const asked = questions.map((question, index) => {
    const point = points.find((item) => item.id === question.pointId);
    return `${index + 1}. ${point ? localQuestion(point, language) : question.prompt}`;
  });
  if (format === "whatsapp") {
    return [words.greeting, ...(known.length ? ["", words.soFar, ...known.map((line) => `• ${line}`)] : []), "", words.intro, "", ...asked, "", words.replyHint].join("\n");
  }
  return [`Subject: ${words.subject}`, "", words.emailGreeting, "", words.greeting, ...(known.length ? ["", words.soFar, ...known.map((line) => `- ${line}`)] : []), "", words.intro, "", ...asked, "", words.replyHint, "", words.signOff].join("\n");
}

export function questionsMessage(points: BriefPoint[], questions: ClientQuestion[], format: "whatsapp" | "email", language: ClientLanguage = "en"): string {
  return forProduct(questionsMessageFor(points, questions, format, language), points);
}

function questionsMessageFor(points: BriefPoint[], questions: ClientQuestion[], format: "whatsapp" | "email", language: ClientLanguage): string {
  if (language !== "en") return localQuestionsMessage(points, questions, format, language);
  const known = understoodSoFar(points);
  if (format === "whatsapp") {
    return [
      "Hi! Thanks for sharing the details of your project.",
      ...(known.length ? ["", "Here's what I have so far:", ...known.map((line) => `• ${line}`)] : []),
      "",
      "Before I send a quote and timeline, could you help me with a few quick questions?",
      "",
      ...questions.map((question, index) => `${index + 1}. ${question.prompt}`),
      "",
      "You can reply with the number and your answer. Thank you!",
    ].join("\n");
  }
  return [
    "Subject: A few questions before I quote your project",
    "",
    "Hi,",
    "",
    "Thank you for sending through the details of your project.",
    ...(known.length ? ["", "Here is what I have understood so far:", ...known.map((line) => `- ${line}`)] : []),
    "",
    "To give you an accurate quote and timeline, could you please confirm the following?",
    "",
    ...questions.flatMap((question, index) => [`${index + 1}. ${question.prompt}`, `   ${question.whyWeAsk}`, ""]),
    "Feel free to reply with the numbers.",
    "",
    "Best regards,",
    "[Your name]",
  ].join("\n");
}

type BriefFormat = "text" | "email" | "whatsapp" | "markdown";

export function briefMessage(points: BriefPoint[], kind: "draft" | "agreed", format: BriefFormat, date = new Date(), view?: BriefView): string {
  return forProduct(briefMessageFor(points, kind, format, date, view), points);
}

function briefMessageFor(points: BriefPoint[], kind: "draft" | "agreed", format: BriefFormat, date: Date, view?: BriefView): string {
  if (kind === "agreed" && view && view.language !== "en") return localBriefMessage(points, format, date, view);
  const bold = (text: string) => format === "markdown" ? `**${text}**` : format === "whatsapp" ? `*${text}*` : text;
  const heading = (text: string, level: 1 | 2) => format === "markdown" ? `${"#".repeat(level)} ${text}` : bold(text);
  const bullet = format === "whatsapp" ? "•" : "-";
  const assumed = points.filter((point) => point.label === "Assumed");

  if (kind === "draft") {
    const agreed = decisionChecklist.filter((item) => valuesFor(points, item.category, false).length);
    const open = decisionChecklist.filter((item) => hasDecision(points, item.category) && !valuesFor(points, item.category).length);
    const body = [
      heading("Project brief (draft)", 1),
      `Date: ${formatDate(date)}`,
      "",
      heading("Agreed so far", 2),
      ...(agreed.length ? agreed.map((item) => `${bullet} ${bold(item.title)}: ${valuesFor(points, item.category, false).join(", ")}`) : [`${bullet} Nothing yet`]),
      "",
      heading("Still to confirm", 2),
      ...(open.length ? open.map((item) => `${bullet} ${item.title}`) : [`${bullet} Nothing, every item has an answer`]),
      ...(assumed.length ? ["", heading("Suggestions to check", 2), ...assumed.map((point) => `${bullet} ${titleOf(point.category)}: ${valueOf(point)}`)] : []),
    ];
    return format === "email"
      ? ["Subject: Draft brief for your project", "", "Hi,", "", "Here is the draft brief so far. The items under \"Still to confirm\" need your answer.", "", ...body, "", "Best regards,", "[Your name]"].join("\n")
      : body.join("\n");
  }

  const sections = briefSections.flatMap((section) => {
    const rows = section.categories.filter((category) => hasDecision(points, category)).map((category) => {
      const values = valuesFor(points, category, true, view);
      return `${bullet} ${bold(titleOf(category))}: ${values.length ? values.join(", ") : "To be confirmed"}`;
    });
    return [heading(section.title, 2), ...rows, ""];
  });
  const assumedNote = assumed.length
    ? [heading("Agreed assumptions", 2), ...assumed.map((point) => `${bullet} ${titleOf(point.category)}: ${valueOf(point)}`), ""]
    : [];
  const deliverables = points.filter((point) => point.label === "Confirmed" && (point.category === "deliverable" || point.category === "feature"));
  const checklist = deliverables.length ? [heading("Deliverables checklist", 2), ...deliverables.map((point) => `${format === "markdown" ? "- [ ]" : "☐"} ${valueIn(point, view).text}`), ""] : [];
  const approval = format === "whatsapp"
    ? ["If everything looks right, please reply \"Approved\" and I'll get started."]
    : [heading("Approval", 2), "Client name: ____________________", "Signature: ____________________", "Date: ____________________"];
  const body = [heading("Project brief", 1), `Version date: ${formatDate(date)}`, "", ...sections, ...checklist, ...assumedNote, ...approval];
  return format === "email"
    ? ["Subject: Project brief for your approval", "", "Hi,", "", "Please find the agreed project brief below. If everything looks right, reply \"Approved\" and I'll get started.", "", ...body, "", "Best regards,", "[Your name]"].join("\n")
    : body.join("\n");
}

/** The agreed brief in the client's language, using the client's own words throughout. */
function localBriefMessage(points: BriefPoint[], format: BriefFormat, date: Date, view: BriefView): string {
  const language = view.language as Exclude<ClientLanguage, "en">;
  const words = wording[language];
  const doc = words.doc;
  const bold = (text: string) => format === "markdown" ? `**${text}**` : format === "whatsapp" ? `*${text}*` : text;
  const heading = (text: string, level: 1 | 2) => format === "markdown" ? `${"#".repeat(level)} ${text}` : bold(text);
  const bullet = format === "whatsapp" ? "•" : "-";
  const title = (category: PointCategory) => words.titles[category] ?? titleOf(category);
  const sections = briefSections.flatMap((section) => [
    heading(doc.sections[section.title as keyof typeof doc.sections] ?? section.title, 2),
    ...section.categories.filter((category) => hasDecision(points, category)).map((category) => {
      const values = valuesFor(points, category, true, view);
      return `${bullet} ${bold(title(category))}: ${values.length ? values.join(", ") : doc.toBeConfirmed}`;
    }),
    "",
  ]);
  const assumed = points.filter((point) => point.label === "Assumed");
  const assumedNote = assumed.length ? [heading(doc.assumptions, 2), ...assumed.map((point) => `${bullet} ${title(point.category)}: ${valueIn(point, view).text}`), ""] : [];
  const deliverables = points.filter((point) => point.label === "Confirmed" && (point.category === "deliverable" || point.category === "feature"));
  const checklist = deliverables.length ? [heading(doc.checklist, 2), ...deliverables.map((point) => `${format === "markdown" ? "- [ ]" : "☐"} ${valueIn(point, view).text}`), ""] : [];
  const approval = format === "whatsapp"
    ? [doc.approveReply]
    : [heading(doc.approval, 2), `${doc.clientName}: ____________________`, `${doc.signature}: ____________________`, `${doc.date}: ____________________`];
  const body = [heading(doc.title, 1), `${doc.date}: ${formatDateIn(language, date)}`, "", ...sections, ...checklist, ...assumedNote, ...approval];
  return format === "email"
    ? [`Subject: ${doc.emailSubject}`, "", words.emailGreeting, "", doc.emailIntro, "", ...body, "", words.signOff].join("\n")
    : body.join("\n");
}
