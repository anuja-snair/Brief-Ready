import { describe, expect, it } from "vitest";
import { historyKey, readHistory, statusOf, titleFromRequest, upsertBrief, type SavedBrief } from "../src/lib/history";
import { rulesOnlyAnalysis } from "../src/lib/rules";

function memoryStorage(initial: Record<string, string>) {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    removeItem: (key: string) => { delete data[key]; },
  };
}

const brief = (id: string, updatedAt: number, requestText = "Build a website."): SavedBrief => ({
  id, title: titleFromRequest(requestText), createdAt: updatedAt, updatedAt, requestText, result: rulesOnlyAnalysis(requestText), replyHistory: [], versions: [],
});

describe("My briefs", () => {
  it("titles a brief from the client's first words, without the greeting", () => {
    expect(titleFromRequest("Hi, we need an app for our college fest where students can register. Need it ASAP!")).toBe("We need an app for our college fest where students can register");
    expect(titleFromRequest("We need a big website with ordering, gallery, blog, newsletter, bookings, reviews and a dashboard for staff")).toBe("We need a big website with ordering, gallery, blog, newsletter,…");
    expect(titleFromRequest("   ")).toBe("Untitled brief");
  });

  it("keeps the newest brief first and replaces an updated one", () => {
    const list = upsertBrief(upsertBrief([], brief("a", 1)), brief("b", 2));
    expect(list.map((item) => item.id)).toEqual(["b", "a"]);
    expect(upsertBrief(list, { ...brief("a", 3) }).map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("moves an old single draft into the list once and survives bad data", () => {
    const storage = memoryStorage({
      [historyKey]: "not json",
      "briefready-draft-v1": JSON.stringify({ requestText: "Build a bakery website.", result: null }),
    });
    const list = readHistory(storage);
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe("Build a bakery website");
    expect(storage.data["briefready-draft-v1"]).toBeUndefined();
  });

  it("reports open items and readiness", () => {
    const status = statusOf(brief("a", 1, "Build a website quickly."));
    expect(status.open).toBeGreaterThan(0);
    expect(status.ready).toBe(false);
  });
});
