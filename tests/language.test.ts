import { describe, expect, it } from "vitest";
import { detectLanguage, localQuestion, toAsciiDigits } from "../src/lib/language";
import { rulesOnlyAnalysis, buildQuestions } from "../src/lib/rules";
import { verifyModelPoints } from "../src/lib/verify";
import { questionsMessage } from "../src/lib/messages";
import { mergeClientReply } from "../src/lib/reply-merge";
import type { BriefPoint } from "../src/lib/types";

const requests = {
  hinglish: "Bhai mujhe apni bakery ke liye ek website chahiye, jaldi se. Online order wala option ho. Budget around 15k hai.",
  hi: "नमस्ते, मुझे अपनी बेकरी के लिए एक वेबसाइट चाहिए। ऑनलाइन ऑर्डर की सुविधा होनी चाहिए। डिज़ाइन मॉडर्न होना चाहिए और काम जल्दी चाहिए। बजट 20 हज़ार रुपये है।",
  ml: "നമസ്കാരം, എന്റെ ബേക്കറിക്ക് ഒരു വെബ്സൈറ്റ് വേണം. ഓൺലൈനായി ഓർഡർ ചെയ്യാനുള്ള സൗകര്യം വേണം. ഡിസൈൻ മോഡേൺ ആയിരിക്കണം. എത്രയും വേഗം വേണം. ബജറ്റ് 25000 രൂപ.",
  ta: "வணக்கம், என் பேக்கரிக்கு ஒரு இணையதளம் வேண்டும். ஆன்லைனில் ஆர்டர் செய்யும் வசதி வேண்டும். டிசைன் மாடர்ன் ஆக இருக்க வேண்டும். சீக்கிரம் வேண்டும். பட்ஜெட் 15000 ரூபாய்.",
};
const find = (points: BriefPoint[], category: string) => points.find((point) => point.category === category);

describe("detecting the client's language", () => {
  it("recognises each supported language", () => {
    expect(detectLanguage(requests.hinglish)).toBe("hinglish");
    expect(detectLanguage(requests.hi)).toBe("hi");
    expect(detectLanguage(requests.ml)).toBe("ml");
    expect(detectLanguage(requests.ta)).toBe("ta");
    expect(detectLanguage("Build a modern website for my bakery with online ordering.")).toBe("en");
  });

  it("does not mistake English with one Indian word for Hinglish", () => {
    expect(detectLanguage("Need a website for my chai shop, budget 10k.")).toBe("en");
  });

  it("reads Hindi, Malayalam and Tamil digits", () => {
    expect(toAsciiDigits("१२ ൩ ௪")).toBe("12 3 4");
  });
});

describe("the built-in rules in each language", () => {
  it.each(Object.entries(requests))("keeps every quote in the client's own words (%s)", (_language, request) => {
    const { points } = rulesOnlyAnalysis(request);
    for (const point of points.filter((item) => item.quotedSpan)) expect(request).toContain(point.quotedSpan);
  });

  it("flags vague deadlines in every language", () => {
    expect(find(rulesOnlyAnalysis(requests.hinglish).points, "deadline")).toMatchObject({ label: "Unclear", quotedSpan: "jaldi se" });
    expect(find(rulesOnlyAnalysis(requests.hi).points, "deadline")).toMatchObject({ label: "Unclear", quotedSpan: "जल्दी" });
    expect(find(rulesOnlyAnalysis(requests.ml).points, "deadline")).toMatchObject({ label: "Unclear", quotedSpan: "എത്രയും വേഗം" });
    expect(find(rulesOnlyAnalysis(requests.ta).points, "deadline")).toMatchObject({ label: "Unclear", quotedSpan: "சீக்கிரம்" });
  });

  it("flags vague design words", () => {
    expect(find(rulesOnlyAnalysis(requests.hi).points, "style")).toMatchObject({ label: "Unclear", quotedSpan: "मॉडर्न" });
    expect(find(rulesOnlyAnalysis(requests.ml).points, "style")).toMatchObject({ label: "Unclear", quotedSpan: "മോഡേൺ" });
    expect(find(rulesOnlyAnalysis(requests.ta).points, "style")).toMatchObject({ label: "Unclear", quotedSpan: "மாடர்ன்" });
  });

  it("accepts a budget with a currency and questions one without", () => {
    expect(find(rulesOnlyAnalysis(requests.hi).points, "budget")?.label).toBe("Confirmed");
    expect(find(rulesOnlyAnalysis(requests.ml).points, "budget")?.label).toBe("Confirmed");
    expect(find(rulesOnlyAnalysis(requests.ta).points, "budget")?.label).toBe("Confirmed");
    expect(find(rulesOnlyAnalysis(requests.hinglish).points, "budget")).toMatchObject({ label: "Unclear", quotedSpan: "Budget around 15k" });
  });

  it("finds the website in every language", () => {
    for (const request of Object.values(requests)) expect(find(rulesOnlyAnalysis(request).points, "platform")?.label).toBe("Confirmed");
  });
});

describe("when the AI is not sure what the client meant", () => {
  it("keeps the client's words and asks them to explain, instead of guessing", () => {
    const [point] = verifyModelPoints([{ point: "Ordering feature", category: "feature", label: "Confirmed", quotedSpan: "ഓർഡർ ചെയ്യാനുള്ള സൗകര്യം", rationale: "", unsure: true }], requests.ml);
    expect(point).toMatchObject({ label: "Unclear", needsMeaning: true, quotedSpan: "ഓർഡർ ചെയ്യാനുള്ള സൗകര്യം" });
    expect(buildQuestions([point])[0].prompt).toBe("You wrote “ഓർഡർ ചെയ്യാനുള്ള സൗകര്യം”. Could you tell me a bit more about what you mean?");
    expect(localQuestion(point, "ml")).toContain("ഓർഡർ ചെയ്യാനുള്ള സൗകര്യം");
  });

  it("matches quotes even when the same letters are encoded differently", () => {
    const decomposed = "café".normalize("NFD");
    const [point] = verifyModelPoints([{ point: "Cafe", category: "goal", label: "Confirmed", quotedSpan: "café", rationale: "" }], `A site for my ${decomposed}`);
    expect(point.label).toBe("Confirmed");
  });
});

describe("questions in the client's language", () => {
  it.each(["hi", "hinglish", "ml", "ta"] as const)("writes the whole message in %s, quoting the client", (language) => {
    const request = language === "hinglish" ? requests.hinglish : requests[language];
    const { points, questions } = rulesOnlyAnalysis(request);
    const message = questionsMessage(points, questions, "whatsapp", language);
    const deadline = find(points, "deadline")!;
    expect(message).toContain(`“${deadline.quotedSpan}”`);
    expect(message).not.toMatch(/Before I send a quote/);
    expect(message.split("\n").filter((line) => /^\d+\. /.test(line))).toHaveLength(questions.length);
  });

  it("still offers English", () => {
    const { points, questions } = rulesOnlyAnalysis(requests.hi);
    expect(questionsMessage(points, questions, "whatsapp", "en")).toMatch(/^Hi! Thanks for sharing/);
  });
});

describe("replies in the client's language", () => {
  it("reads numbered answers, including Malayalam digits, and keeps undecided ones open", () => {
    const { points, questions } = rulesOnlyAnalysis(requests.ml);
    const order = questions.map((question) => points.find((point) => point.id === question.pointId)!.category);
    const deadlineNumber = order.indexOf("deadline") + 1;
    const contentNumber = order.indexOf("content") + 1;
    const digits = "൦൧൨൩൪൫൬൭൮൯";
    const reply = `${digits[deadlineNumber]}. ജനുവരി 20-നുള്ളിൽ വേണം\n${contentNumber}. ഇപ്പോൾ അറിയില്ല`;
    const updated = mergeClientReply(points, reply, order);
    expect(find(updated, "deadline")).toMatchObject({ label: "Confirmed", quotedSpan: "ജനുവരി 20-നുള്ളിൽ വേണം", source: "client reply" });
    expect(find(updated, "content")).toMatchObject({ label: "Unclear", quotedSpan: "ഇപ്പോൾ അറിയില്ല" });
  });

  it("keeps a Hindi undecided answer open", () => {
    const { points, questions } = rulesOnlyAnalysis(requests.hi);
    const order = questions.map((question) => points.find((point) => point.id === question.pointId)!.category);
    const last = order.at(-1)!;
    const updated = mergeClientReply(points, `${order.length}. अभी पता नहीं`, order);
    expect(find(updated, last)).toMatchObject({ label: "Unclear", quotedSpan: "अभी पता नहीं", source: "client reply" });
  });
});

describe("the agreed brief in the client's language or in English", () => {
  const goal: BriefPoint = { id: "g", point: "A website for the bakery", category: "goal", label: "Confirmed", quotedSpan: "എന്റെ ബേക്കറിക്ക് ഒരു വെബ്സൈറ്റ് വേണം", source: "request", rationale: "", impact: "low", verified: false, editedValue: "A website for the bakery" };
  const pages: BriefPoint = { id: "s", point: "Pages", category: "scope", label: "Confirmed", quotedSpan: "എനിക്ക് താഴെ പറയുന്ന പേജുകൾ വേണം:\n- ഹോം\n- മെനു", source: "client reply", rationale: "", impact: "high", verified: false, editedValue: "ഹോം, മെനു" };
  const points = [goal, pages];

  it("uses the client's own words and Malayalam headings in the Malayalam version", async () => {
    const { briefMessage } = await import("../src/lib/messages");
    const text = briefMessage(points, "agreed", "text", new Date(2026, 11, 12), { language: "ml", clientLanguage: "ml" });
    expect(text).toContain("പ്രോജക്റ്റ് ബ്രീഫ്");
    expect(text).toContain("എന്റെ ബേക്കറിക്ക് ഒരു വെബ്സൈറ്റ് വേണം");
    expect(text).toContain("ഹോം, മെനു");
    expect(text).not.toContain("A website for the bakery");
  });

  it("asks for English only for the client's words, and shows translations with the original kept", async () => {
    const { textsToTranslate, valueIn } = await import("../src/lib/messages");
    expect(textsToTranslate(points, { language: "en", clientLanguage: "ml" })).toEqual(["ഹോം, മെനു"]);
    expect(valueIn(goal, { language: "en", clientLanguage: "ml" })).toEqual({ text: "A website for the bakery" });
    expect(valueIn(pages, { language: "en", clientLanguage: "ml", translations: { "ഹോം, മെനു": "Home, menu" } })).toEqual({ text: "Home, menu", original: "ഹോം, മെനു" });
    expect(valueIn(pages, { language: "en", clientLanguage: "ml" })).toEqual({ text: "ഹോം, മെനു", untranslated: true });
  });

  it("keeps the English copy free of notes about translation", async () => {
    const { briefMessage } = await import("../src/lib/messages");
    const text = briefMessage(points, "agreed", "text", new Date(), { language: "en", clientLanguage: "ml", translations: { "ഹോം, മെനു": "Home, menu" } });
    expect(text).toContain("Pages or screens: Home, menu");
    expect(text).not.toContain("translated");
  });
});

describe("asking which language the website should be in", () => {
  it("asks a client who writes in an Indian language, but not an English request that says nothing", async () => {
    const { websiteLanguagePoint } = await import("../src/lib/rules");
    expect(websiteLanguagePoint("Build a website for my bakery.")).toBeNull();
    expect(websiteLanguagePoint(requests.ml)).toMatchObject({ category: "language", label: "Missing" });
    expect(websiteLanguagePoint(requests.hinglish)).toMatchObject({ label: "Missing" });
  });

  it("confirms a language the request states, with the client's words", async () => {
    const { websiteLanguagePoint } = await import("../src/lib/rules");
    expect(websiteLanguagePoint("Build a bakery website in English and Malayalam.")).toMatchObject({ label: "Confirmed", quotedSpan: "in English and Malayalam" });
    expect(websiteLanguagePoint("വെബ്സൈറ്റ് മലയാളത്തിലും ഇംഗ്ലീഷിലും വേണം")).toMatchObject({ label: "Confirmed", quotedSpan: "മലയാളത്തിലും ഇംഗ്ലീഷിലും" });
    expect(websiteLanguagePoint("मुझे हिंदी में वेबसाइट चाहिए")).toMatchObject({ label: "Confirmed", quotedSpan: "हिंदी में" });
  });

  it("puts the question in the client's language and reads the answer", () => {
    const { points, questions } = rulesOnlyAnalysis(requests.ml);
    const language = find(points, "language")!;
    expect(localQuestion(language, "ml")).toBe("വെബ്സൈറ്റ് ഏത് ഭാഷയിലായിരിക്കണം: ഇംഗ്ലീഷ്, മലയാളം, അതോ രണ്ടും?");
    const order = questions.map((question) => points.find((point) => point.id === question.pointId)!.category);
    if (order.includes("language")) {
      const updated = mergeClientReply(points, `${order.indexOf("language") + 1}. ഇംഗ്ലീഷും മലയാളവും`, order);
      expect(find(updated, "language")).toMatchObject({ label: "Confirmed", quotedSpan: "ഇംഗ്ലീഷും മലയാളവും" });
    }
    // Answered out of order, it still lands on the language item.
    const misnumbered = mergeClientReply(points, "1. English and Malayalam", ["deadline", ...order.filter((category) => category !== "deadline")]);
    expect(find(misnumbered, "language")).toMatchObject({ label: "Confirmed", quotedSpan: "English and Malayalam" });
  });
});

describe("the Hindi test the team ran", () => {
  it("shows a listed answer as a tidy list in the questions message", () => {
    const { points, questions } = rulesOnlyAnalysis(requests.hi);
    const order = questions.map((question) => points.find((point) => point.id === question.pointId)!.category);
    const pagesAt = order.indexOf("scope") + 1;
    const updated = mergeClientReply(points, `${pagesAt}. मुझे ये पेज चाहिए:\n- होम\n- मेनू\n- ऑर्डर\n- संपर्क`, order);
    const message = questionsMessage(updated, [], "whatsapp", "hi");
    expect(message).toContain("पेज या स्क्रीन: होम, मेनू, ऑर्डर, संपर्क");
    expect(message).not.toContain("- होम");
  });

  it("accepts a design answer that names colours in Hindi", async () => {
    const { hasConcreteDetail } = await import("../src/lib/reply-merge");
    expect(hasConcreteDetail("style", "हमें सफ़ेद और भूरे रंग पसंद हैं, जैसे Theobroma की वेबसाइट")).toBe(true);
  });
});

describe("English beside the client's words, for users who don't read their language", () => {
  it("asks for English for each request sentence, quote and answer, but never for English text", async () => {
    const { textsToShowInEnglish } = await import("../src/lib/messages");
    const { points } = rulesOnlyAnalysis(requests.ta);
    const texts = textsToShowInEnglish(points, requests.ta);
    expect(texts).toContain("வணக்கம், என் பேக்கரிக்கு ஒரு இணையதளம் வேண்டும்");
    expect(texts).toContain("சீக்கிரம்");
    expect(texts.every((text) => !/^[\x00-\x7F]*$/.test(text))).toBe(true);
    expect(textsToShowInEnglish(points, requests.ta, Object.fromEntries(texts.map((text) => [text, "x"])))).toEqual([]);
    expect(textsToShowInEnglish(rulesOnlyAnalysis("Build a website for my bakery.").points, "Build a website for my bakery.")).toEqual([]);
  });

  it("leaves Website language out of an English client's brief, where it was never asked", async () => {
    const { briefMessage } = await import("../src/lib/messages");
    const english = rulesOnlyAnalysis("Build a website for my bakery.").points;
    expect(briefMessage(english, "draft", "text")).not.toContain("Website language");
    expect(briefMessage(rulesOnlyAnalysis(requests.ta).points, "draft", "text")).toContain("Website language");
  });
});

describe("wording sent back to a Malayalam client who wants an Android app", () => {
  const request = "നമസ്കാരം, എന്റെ ട്യൂഷൻ സെന്ററിന് ഒരു ആപ്പ് വേണം. കുട്ടികൾക്ക് ക്ലാസ് നോട്ടുകൾ കാണാനും ഫീസ് ഓൺലൈനായി അടയ്ക്കാനും പറ്റണം. ഡിസൈൻ മോഡേൺ ആയിരിക്കണം. അടുത്ത മാസം തന്നെ വേണം. ബജറ്റ് 40000 രൂപ.";

  it("asks for an exact date instead of taking 'next month' as the deadline", async () => {
    const { points } = rulesOnlyAnalysis(request);
    const deadline = points.find((point) => point.category === "deadline");
    expect(deadline?.label).toBe("Unclear");
    const { flagVagueTerms } = await import("../src/lib/rules");
    const fromAi = flagVagueTerms([{ id: "d", point: "Next month", category: "deadline", label: "Confirmed", quotedSpan: "അടുത്ത മാസം തന്നെ വേണം", rationale: "", editedValue: "Next month", source: "request", verified: false } as never]);
    expect(fromAi[0].label).toBe("Unclear");
    const dated = flagVagueTerms([{ id: "d", point: "15 next month", category: "deadline", label: "Confirmed", quotedSpan: "by 15th next month", rationale: "", editedValue: "15 next month", source: "request", verified: false } as never]);
    expect(dated[0].label).toBe("Confirmed");
  });

  it("says 'app' not 'website', 'your' not 'my', and 'budget' once", async () => {
    const { questionsMessage } = await import("../src/lib/messages");
    const { points } = rulesOnlyAnalysis(request);
    const withPlatform = [...points.filter((point) => point.category !== "platform"),
      { id: "p", point: "Android app", category: "platform", label: "Confirmed", quotedSpan: "ആൻഡ്രോയിഡ് മൊബൈൽ ആപ്പ് മാത്രം മതി", rationale: "", editedValue: "ആൻഡ്രോയിഡ് മൊബൈൽ ആപ്പ് മാത്രം മതി", source: "client reply", verified: false } as never];
    const language = withPlatform.find((point) => point.category === "language")!;
    const text = questionsMessage(withPlatform, [{ id: "q", pointId: language.id, prompt: "Which language should the website be in: English, your language, or both?", whyWeAsk: "" }] as never, "whatsapp", "ml");
    expect(text).toContain("ആപ്പ് ഏത് ഭാഷയിലായിരിക്കണം");
    expect(text).not.toContain("വെബ്സൈറ്റ്");
    expect(text).not.toContain("എന്റെ");
    expect(text).toContain("ബജറ്റ്: 40000 രൂപ");
  });

  it("keeps 'website' when the client wants a website", async () => {
    const { questionsMessage } = await import("../src/lib/messages");
    const { points } = rulesOnlyAnalysis(requests.ta);
    const language = points.find((point) => point.category === "language")!;
    const text = questionsMessage(points, [{ id: "q", pointId: language.id, prompt: "", whyWeAsk: "" }] as never, "whatsapp", "ta");
    expect(text).toContain("இணையதளம் எந்த மொழியில்");
  });
});

describe("an app-only Malayalam brief", () => {
  it("has no 'website' anywhere in the questions or the Scope section", async () => {
    const { questionsMessage, briefMessage } = await import("../src/lib/messages");
    const request = "എന്റെ ട്യൂഷൻ സെന്ററിന് ഒരു ആൻഡ്രോയിഡ് ആപ്പ് വേണം. ഡിസൈൻ മോഡേൺ ആയിരിക്കണം.";
    const { points, questions } = rulesOnlyAnalysis(request);
    const asked = questionsMessage(points, questions, "whatsapp", "ml");
    const brief = briefMessage(points, "agreed", "text", new Date(), { language: "ml", clientLanguage: "ml" });
    const english = briefMessage(points, "agreed", "text", new Date(), { language: "en", clientLanguage: "ml" });
    for (const text of [asked, brief]) expect(text).not.toMatch(/വെബ്സൈറ്റ്/);
    expect(points.find((point) => point.category === "platform")?.label).toBe("Confirmed");
    expect(brief).toContain("ആപ്പിന്റെ ഭാഷ");
    expect(english).toContain("App language");
    expect(english).not.toMatch(/website/i);
  });
});
