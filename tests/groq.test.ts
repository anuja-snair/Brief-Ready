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
});
