import { NextResponse } from "next/server";
import { translateTexts } from "@/lib/groq";
import { isClientLanguage, languageName } from "@/lib/language";

export const runtime = "nodejs";

const windowMs = 60_000;
const maxRequestsPerWindow = 12;
const requestCounts = new Map<string, { count: number; resetAt: number }>();

/** English translations of the client's words, for the English copy of the agreed brief. */
export async function POST(request: Request) {
  const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  const now = Date.now();
  const current = requestCounts.get(clientIp);
  if (current && now < current.resetAt && current.count >= maxRequestsPerWindow) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute and try again." }, { status: 429 });
  }
  requestCounts.set(clientIp, current && now < current.resetAt ? { count: current.count + 1, resetAt: current.resetAt } : { count: 1, resetAt: now + windowMs });

  let body: { texts?: unknown; language?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const texts = Array.isArray(body.texts) ? body.texts.filter((text): text is string => typeof text === "string" && text.trim().length > 0) : [];
  if (!texts.length || texts.length > 30 || texts.some((text) => text.length > 1000)) {
    return NextResponse.json({ error: "Send between 1 and 30 short texts." }, { status: 400 });
  }
  const language = isClientLanguage(body.language) && body.language !== "en" ? languageName[body.language] : "";
  return NextResponse.json(await translateTexts(texts, language));
}
