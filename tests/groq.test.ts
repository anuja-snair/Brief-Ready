import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeRequest } from "../src/lib/groq";

const request = "Build a website for my bakery with online ordering.";

function groqReply(content: string, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status === 200,
    status,
    json: async () => ({ choices: [{ message: { content } }] }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Groq analysis", () => {
  it("explains the fallback when no key is set", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    const result = await analyzeRequest(request);
    expect(result.usedFallback).toBe(true);
    expect(result.fallbackReason).toBe("no GROQ_API_KEY is set on the server");
  });

  it("keeps good points when the model slips on casing or one bad item", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.stubGlobal("fetch", groqReply(JSON.stringify({
      points: [
        { point: "Online ordering", category: "Feature", label: "confirmed", quotedSpan: "online ordering" },
        { point: 42, category: "scope", label: "Missing", quotedSpan: "" },
      ],
    })));
    const result = await analyzeRequest(request);
    expect(result.usedFallback).toBe(false);
    const ordering = result.points.find((point) => point.quotedSpan === "online ordering");
    expect(ordering?.label).toBe("Confirmed");
    expect(ordering?.category).toBe("feature");
  });

  it("still downgrades a Confirmed point whose quote is invented", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.stubGlobal("fetch", groqReply(JSON.stringify({
      points: [{ point: "Five pages", category: "scope", label: "Confirmed", quotedSpan: "five pages" }],
    })));
    const result = await analyzeRequest(request);
    expect(result.points.find((point) => point.point === "Five pages")?.label).toBe("Unclear");
  });

  it("names the HTTP status when Groq refuses the key", async () => {
    vi.stubEnv("GROQ_API_KEY", "bad-key");
    vi.stubGlobal("fetch", groqReply("", 401));
    const result = await analyzeRequest(request);
    expect(result.usedFallback).toBe(true);
    expect(result.fallbackReason).toBe("Groq returned HTTP 401");
  });

  it("turns a genuine but vague quote into Unclear on the Groq path", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const vagueRequest = "We need an app for our fest. Should look like the Zomato app. Need it ASAP!";
    vi.stubGlobal("fetch", groqReply(JSON.stringify({
      points: [
        { point: "Look like Zomato", category: "style", label: "Confirmed", quotedSpan: "Should look like the Zomato app" },
        { point: "ASAP", category: "deadline", label: "Confirmed", quotedSpan: "Need it ASAP!" },
      ],
    })));
    const result = await analyzeRequest(vagueRequest);
    expect(result.points.find((point) => point.category === "style")?.label).toBe("Unclear");
    expect(result.points.find((point) => point.category === "deadline")?.label).toBe("Unclear");
    expect(result.questions.some((question) => question.prompt.endsWith("What is the exact deadline?"))).toBe(true);
  });

  it("fills decisions the model missed with what the rule engine found", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const payRequest = "Build a fest website where students pay the entry fee.";
    vi.stubGlobal("fetch", groqReply(JSON.stringify({
      points: [
        { point: "Fest website", category: "goal", label: "Confirmed", quotedSpan: "Build a fest website" },
        { point: "Payments", category: "integration", label: "Missing", quotedSpan: "" },
      ],
    })));
    const result = await analyzeRequest(payRequest);
    const payments = result.points.filter((point) => point.category === "integration");
    expect(payments.map((point) => point.label)).toEqual(["Confirmed"]);
    expect(payRequest).toContain(payments[0].quotedSpan);
  });

  it("keeps a budget without a currency Unclear even if the model confirms it", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.stubGlobal("fetch", groqReply(JSON.stringify({
      points: [{ point: "Budget", category: "budget", label: "Confirmed", quotedSpan: "Budget 20k" }],
    })));
    const result = await analyzeRequest("Build a bakery website. Budget 20k.");
    expect(result.points.find((point) => point.category === "budget")?.label).toBe("Unclear");
  });
});

describe("Groq analysis of a request in an Indian language", () => {
  const hindi = "नमस्ते, मुझे अपनी बेकरी के लिए एक वेबसाइट चाहिए। ऑनलाइन ऑर्डर की सुविधा होनी चाहिए। काम जल्दी चाहिए।";

  it("tells the model the language, keeps quotes in Hindi and asks about unsure phrases", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetchMock = groqReply(JSON.stringify({
      points: [
        { point: "A website for a bakery", category: "goal", label: "Confirmed", quotedSpan: "मुझे अपनी बेकरी के लिए एक वेबसाइट चाहिए", confidence: "high" },
        { point: "Online ordering", category: "feature", label: "Confirmed", quotedSpan: "ऑनलाइन ऑर्डर की सुविधा", confidence: "low" },
        { point: "Wants it soon", category: "deadline", label: "Confirmed", quotedSpan: "काम जल्दी चाहिए", confidence: "high" },
        { point: "A translated quote", category: "budget", label: "Confirmed", quotedSpan: "budget 20k", confidence: "high" },
      ],
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await analyzeRequest(hindi);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages[0].content).toMatch(/never translate or transliterate a quote/);
    expect(body.messages[1].content).toMatch(/^The request appears to be in Hindi\./);
    expect(result.language).toBe("hi");
    const byCategory = (category: string) => result.points.find((point) => point.category === category);
    expect(byCategory("goal")).toMatchObject({ label: "Confirmed", quotedSpan: "मुझे अपनी बेकरी के लिए एक वेबसाइट चाहिए" });
    expect(byCategory("feature")).toMatchObject({ label: "Unclear", needsMeaning: true });
    // Vague even though the model called it Confirmed.
    expect(byCategory("deadline")).toMatchObject({ label: "Unclear", quotedSpan: "काम जल्दी चाहिए" });
    // A quote that is not in the request (for example translated) is never Confirmed.
    expect(result.points.some((point) => point.quotedSpan === "budget 20k")).toBe(false);
  });

  it("reports English requests as English and sends no language hint", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetchMock = groqReply(JSON.stringify({ points: [{ point: "Bakery website", category: "goal", label: "Confirmed", quotedSpan: "Build a website for my bakery" }] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await analyzeRequest(request);
    expect(result.language).toBe("en");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).messages[1].content).toMatch(/^Analyze this/);
  });
});

describe("translating the client's words for the English brief", () => {
  it("keeps the original when there is no key", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    const { translateTexts } = await import("../src/lib/groq");
    expect(await translateTexts(["ഹോം, മെനു"], "Malayalam")).toEqual({ translations: [null], reason: "no GROQ_API_KEY is set on the server" });
  });

  it("returns every translation, flagging the ones the model was unsure of", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.stubGlobal("fetch", groqReply(JSON.stringify({ translations: [{ text: "Home, menu", confidence: "high" }, { text: "maybe something", confidence: "low" }] })));
    const { translateTexts } = await import("../src/lib/groq");
    expect(await translateTexts(["ഹോം, മെനു", "അടിപൊളി"], "Malayalam")).toEqual({ translations: ["Home, menu", "maybe something"], unsure: [false, true] });
  });
});

describe("vague design words filed under the wrong item", () => {
  it("moves them to Design, so the client is asked for examples rather than features", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const tamil = "வணக்கம், என் துணிக்கடைக்கு ஒரு இணையதளம் வேண்டும். ஆடைகளை ஆன்லைனில் விற்க வேண்டும். டிசைன் சிம்பிள் மற்றும் அழகான இருக்க வேண்டும். சீக்கிரம் வேண்டும். பட்ஜெட் 30000 ரூபாய்.";
    vi.stubGlobal("fetch", groqReply(JSON.stringify({ points: [
      { point: "Simple, beautiful design", category: "feature", label: "Confirmed", quotedSpan: "டிசைன் சிம்பிள் மற்றும் அழகான இருக்க வேண்டும்", confidence: "high" },
    ] })));
    const result = await analyzeRequest(tamil);
    const design = result.points.find((point) => point.quotedSpan === "டிசைன் சிம்பிள் மற்றும் அழகான இருக்க வேண்டும்");
    expect(design).toMatchObject({ category: "style", label: "Unclear" });
    expect(result.points.some((point) => point.category === "feature" && point.label === "Missing")).toBe(true);
    const { localQuestion } = await import("../src/lib/language");
    expect(localQuestion(design!, "ta")).toContain("இணையதளங்கள் அல்லது உதாரணங்களை அனுப்ப முடியுமா");
  });
});
