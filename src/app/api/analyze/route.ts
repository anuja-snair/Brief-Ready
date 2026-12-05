import { NextResponse } from "next/server";
import { analyzeRequest } from "@/lib/groq";

export const runtime = "nodejs";

const requestLimit = 12_000;
const windowMs = 60_000;
const maxRequestsPerWindow = 12;
const requestCounts = new Map<string, { count: number; resetAt: number }>();

export async function POST(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const clientIp = forwardedFor || request.headers.get("x-real-ip") || "unknown";
  const now = Date.now();
  const current = requestCounts.get(clientIp);
  if (current && now < current.resetAt && current.count >= maxRequestsPerWindow) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute and try again." }, { status: 429 });
  }
  requestCounts.set(clientIp, current && now < current.resetAt
    ? { count: current.count + 1, resetAt: current.resetAt }
    : { count: 1, resetAt: now + windowMs });

  const rawBody = await request.text();
  if (rawBody.length > requestLimit * 4) {
    return NextResponse.json({ error: `Requests must be ${requestLimit.toLocaleString()} characters or fewer.` }, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const text = body && typeof body === "object" && "text" in body ? body.text : undefined;
  if (typeof text !== "string" || !text.trim()) {
    return NextResponse.json({ error: "Add a project request to analyze." }, { status: 400 });
  }
  if (text.length > requestLimit) {
    return NextResponse.json({ error: `Requests must be ${requestLimit.toLocaleString()} characters or fewer.` }, { status: 413 });
  }

  return NextResponse.json(await analyzeRequest(text));
}