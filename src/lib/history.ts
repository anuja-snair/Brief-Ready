import type { AnalysisResult } from "./types";
import { sanitiseVersions, type BriefVersion } from "./versions";

/**
 * "My briefs": every reviewed request. Guests keep them in this browser's storage;
 * signed-in users keep them in their private account (see cloud.ts).
 */
export interface SavedBrief {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  requestText: string;
  result: AnalysisResult | null;
  replyHistory: string[];
  /** Every saved state of the brief, oldest first. */
  versions: BriefVersion[];
}

export const historyKey = "briefready-history-v1";
const legacyDraftKey = "briefready-draft-v1";
export const maxBriefs = 50;
export const maxAccountBriefs = 500;

export function newBriefId(): string {
  return `brief-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** A short title from the client's own first words. */
export function titleFromRequest(requestText: string): string {
  const firstLine = requestText.replace(/\s+/g, " ").trim().replace(/^(hi|hello|hey|dear)[^.,!?]*[,!.]?\s*/i, "");
  let text = firstLine || requestText.trim();
  // Prefer the first full sentence when it is a reasonable length.
  const sentence = text.match(/^.{12,90}?[.!?](?=\s|$)/)?.[0];
  if (sentence) text = sentence.replace(/[.!]+$/, "");
  text = text.charAt(0).toUpperCase() + text.slice(1);
  if (text.length <= 70) return text || "Untitled brief";
  return `${text.slice(0, 70).replace(/\s+\S*$/, "")}…`;
}

export function statusOf(brief: SavedBrief): { open: number; toTick: number; ready: boolean } {
  const points = brief.result?.points ?? [];
  const open = points.filter((point) => point.label === "Missing" || point.label === "Unclear").length;
  const toTick = points.filter((point) => point.label === "Assumed" && !point.verified).length;
  return { open, toTick, ready: Boolean(brief.result) && open === 0 && toTick === 0 };
}

function isSavedBrief(value: unknown): value is SavedBrief {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.requestText === "string" && typeof item.updatedAt === "number";
}

/** Checks one stored brief and fills safe defaults; returns null for anything unusable. */
export function sanitiseBrief(value: unknown): SavedBrief | null {
  if (!isSavedBrief(value)) return null;
  const brief = value;
  return {
    id: brief.id,
    title: typeof brief.title === "string" && brief.title ? brief.title : titleFromRequest(brief.requestText),
    createdAt: typeof brief.createdAt === "number" ? brief.createdAt : brief.updatedAt,
    updatedAt: brief.updatedAt,
    requestText: brief.requestText,
    result: brief.result && Array.isArray(brief.result.points) ? brief.result : null,
    replyHistory: Array.isArray(brief.replyHistory) ? brief.replyHistory.filter((item) => typeof item === "string") : [],
    versions: sanitiseVersions((brief as { versions?: unknown }).versions),
  };
}

/** Reads the saved list, moving an old single draft into it once. Never throws. */
export function readHistory(storage: Pick<Storage, "getItem" | "removeItem">): SavedBrief[] {
  let briefs: SavedBrief[] = [];
  try {
    const parsed = JSON.parse(storage.getItem(historyKey) ?? "[]");
    if (Array.isArray(parsed)) {
      briefs = parsed.map(sanitiseBrief).filter((brief): brief is SavedBrief => brief !== null);
    }
  } catch {
    briefs = [];
  }
  try {
    const legacy = JSON.parse(storage.getItem(legacyDraftKey) ?? "null");
    if (legacy && typeof legacy.requestText === "string" && legacy.requestText.trim()) {
      const now = Date.now();
      briefs.unshift({
        id: newBriefId(),
        title: titleFromRequest(legacy.requestText),
        createdAt: now,
        updatedAt: now,
        requestText: legacy.requestText,
        result: legacy.result && Array.isArray(legacy.result.points) ? legacy.result : null,
        replyHistory: Array.isArray(legacy.replyHistory) ? legacy.replyHistory : [],
        versions: [],
      });
    }
    storage.removeItem(legacyDraftKey);
  } catch {
    storage.removeItem(legacyDraftKey);
  }
  return briefs.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, maxBriefs);
}

/** Adds or updates one brief and keeps the newest first. */
export function upsertBrief(briefs: SavedBrief[], brief: SavedBrief, limit = maxBriefs): SavedBrief[] {
  const rest = briefs.filter((item) => item.id !== brief.id);
  return [brief, ...rest].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
}

export function formatWhen(time: number): string {
  return new Date(time).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
