import { describe, expect, it, vi } from "vitest";
import { briefsToMove, deleteAccountBriefs, fromRow, mergeBriefs, saveAccountBriefs, toRow } from "../src/lib/cloud";
import type { SavedBrief } from "../src/lib/history";

const brief = (id: string, updatedAt: number, extra: Partial<SavedBrief> = {}): SavedBrief => ({
  id,
  title: `Brief ${id}`,
  createdAt: 1000,
  updatedAt,
  requestText: `Request ${id}`,
  result: null,
  replyHistory: [], versions: [],
  ...extra,
});

describe("account rows", () => {
  it("round-trips a brief through a database row", () => {
    const original = brief("a", Date.UTC(2026, 11, 12, 10), { replyHistory: ["Deadline: 20 January"] });
    const back = fromRow(toRow(original));
    expect(back).toEqual(original);
  });

  it("rejects rows that are not briefs", () => {
    expect(fromRow(null)).toBeNull();
    expect(fromRow({ id: 5 })).toBeNull();
    expect(fromRow({ id: "x", request_text: 3, updated_at: "2026-12-12" })).toBeNull();
  });

  it("keeps database limits", () => {
    const row = toRow(brief("long", 1, { title: "t".repeat(400), requestText: "r".repeat(13000) }));
    expect(row.title.length).toBe(200);
    expect(row.request_text.length).toBe(12000);
  });
});

describe("moving browser briefs into an account", () => {
  it("moves only briefs the account does not have, or has an older copy of", () => {
    const local = [brief("new", 5), brief("newer-here", 9), brief("older-here", 2)];
    const account = [brief("newer-here", 4), brief("older-here", 7)];
    expect(briefsToMove(local, account).map((item) => item.id)).toEqual(["new", "newer-here"]);
  });

  it("has nothing left to move after a move, so running it twice adds no copies", () => {
    const local = [brief("a", 3), brief("b", 4)];
    const account = mergeBriefs([], briefsToMove(local, []));
    expect(briefsToMove(local, account)).toEqual([]);
    expect(mergeBriefs(account, local)).toHaveLength(2);
  });

  it("merges by id, keeping the newest copy first", () => {
    const merged = mergeBriefs([brief("a", 1), brief("b", 8)], [brief("a", 5), brief("c", 3)]);
    expect(merged.map((item) => [item.id, item.updatedAt])).toEqual([["b", 8], ["a", 5], ["c", 3]]);
  });
});

describe("saving to the account", () => {
  function fakeClient(error: unknown = null) {
    const upsert = vi.fn().mockResolvedValue({ error });
    const inFilter = vi.fn().mockResolvedValue({ error });
    const remove = vi.fn(() => ({ in: inFilter }));
    const from = vi.fn(() => ({ upsert, delete: remove }));
    return { client: { from } as never, from, upsert, remove, inFilter };
  }

  it("upserts on the brief id so saving again never duplicates", async () => {
    const fake = fakeClient();
    await saveAccountBriefs(fake.client, [brief("a", 2)]);
    expect(fake.from).toHaveBeenCalledWith("briefs");
    expect(fake.upsert).toHaveBeenCalledWith([expect.objectContaining({ id: "a" })], { onConflict: "user_id,id" });
  });

  it("does nothing for empty lists", async () => {
    const fake = fakeClient();
    await saveAccountBriefs(fake.client, []);
    await deleteAccountBriefs(fake.client, []);
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("reports database errors to the caller", async () => {
    const fake = fakeClient(new Error("network down"));
    await expect(saveAccountBriefs(fake.client, [brief("a", 1)])).rejects.toThrow("network down");
    await expect(deleteAccountBriefs(fake.client, ["a"])).rejects.toThrow("network down");
  });
});
