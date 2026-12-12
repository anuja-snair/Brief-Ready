import type { SupabaseClient } from "@supabase/supabase-js";
import { maxAccountBriefs, sanitiseBrief, type SavedBrief } from "./history";

/**
 * Briefs in the user's private account (Supabase table `briefs`).
 * Row-level security in the database means each user can only reach their own rows,
 * so nothing here filters by user: the database does it.
 */

export interface BriefRow {
  id: string;
  title: string;
  request_text: string;
  result: unknown;
  reply_history: unknown;
  versions: unknown;
  created_at: string;
  updated_at: string;
}

export function toRow(brief: SavedBrief): BriefRow {
  return {
    id: brief.id,
    title: brief.title.slice(0, 200),
    request_text: brief.requestText.slice(0, 12000),
    result: brief.result,
    reply_history: brief.replyHistory,
    versions: brief.versions,
    created_at: new Date(brief.createdAt).toISOString(),
    updated_at: new Date(brief.updatedAt).toISOString(),
  };
}

export function fromRow(row: unknown): SavedBrief | null {
  if (!row || typeof row !== "object") return null;
  const item = row as Partial<BriefRow>;
  const updatedAt = Date.parse(String(item.updated_at ?? ""));
  const createdAt = Date.parse(String(item.created_at ?? ""));
  return sanitiseBrief({
    id: item.id,
    title: item.title,
    requestText: item.request_text,
    result: item.result,
    replyHistory: item.reply_history,
    versions: item.versions,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
    createdAt: Number.isFinite(createdAt) ? createdAt : undefined,
  });
}

/** Browser briefs that still need moving: not in the account yet, or newer than the account's copy. */
export function briefsToMove(local: SavedBrief[], account: SavedBrief[]): SavedBrief[] {
  const inAccount = new Map(account.map((brief) => [brief.id, brief]));
  return local.filter((brief) => {
    const existing = inAccount.get(brief.id);
    return !existing || brief.updatedAt > existing.updatedAt;
  });
}

/** Combines two lists by id, keeping the newer copy of each brief, newest first. */
export function mergeBriefs(base: SavedBrief[], incoming: SavedBrief[], limit = maxAccountBriefs): SavedBrief[] {
  const byId = new Map(base.map((brief) => [brief.id, brief]));
  for (const brief of incoming) {
    const existing = byId.get(brief.id);
    if (!existing || brief.updatedAt >= existing.updatedAt) byId.set(brief.id, brief);
  }
  return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
}

export async function loadAccountBriefs(client: SupabaseClient): Promise<SavedBrief[]> {
  const { data, error } = await client
    .from("briefs")
    .select("id,title,request_text,result,reply_history,versions,created_at,updated_at")
    .order("updated_at", { ascending: false })
    .limit(maxAccountBriefs);
  if (error) throw error;
  return (data ?? []).map(fromRow).filter((brief): brief is SavedBrief => brief !== null);
}

export async function saveAccountBriefs(client: SupabaseClient, briefs: SavedBrief[]): Promise<void> {
  if (!briefs.length) return;
  // The primary key is (user_id, id), so saving the same brief again updates it instead of adding a copy.
  const { error } = await client.from("briefs").upsert(briefs.map(toRow), { onConflict: "user_id,id" });
  if (error) throw error;
}

export async function deleteAccountBriefs(client: SupabaseClient, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await client.from("briefs").delete().in("id", ids);
  if (error) throw error;
}
