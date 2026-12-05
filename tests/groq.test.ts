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
