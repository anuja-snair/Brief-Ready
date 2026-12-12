import { describe, expect, it } from "vitest";
import { forgetAccount, parseKnownAccounts, rememberAccount } from "../src/lib/known-accounts";

describe("accounts remembered for Switch account", () => {
  const a = { email: "a@example.com", name: "A", provider: "google" as const };
  const b = { email: "b@example.com", name: "B", provider: "email" as const };

  it("keeps the latest first, without duplicates, and at most five", () => {
    let list = rememberAccount(rememberAccount([], a), b);
    expect(list.map((item) => item.email)).toEqual(["b@example.com", "a@example.com"]);
    list = rememberAccount(list, { ...a, email: "A@example.com" });
    expect(list.map((item) => item.email)).toEqual(["A@example.com", "b@example.com"]);
    for (let i = 0; i < 8; i++) list = rememberAccount(list, { ...b, email: `x${i}@example.com` });
    expect(list).toHaveLength(5);
  });

  it("forgets an account and ignores anything malformed", () => {
    expect(forgetAccount([a, b], "A@EXAMPLE.com")).toEqual([b]);
    expect(parseKnownAccounts("not json")).toEqual([]);
    expect(parseKnownAccounts(JSON.stringify([a, { email: "no-at", name: "x", provider: "google" }, { ...b, password: "x" }]))).toHaveLength(2);
  });
});

describe("sessions kept for switching", () => {
  it("reads only well-formed sessions", async () => {
    const { parseSessions } = await import("../src/lib/known-accounts");
    expect(parseSessions(JSON.stringify({ u1: { access_token: "a", refresh_token: "r" }, u2: { access_token: "a" }, u3: null }))).toEqual({ u1: { access_token: "a", refresh_token: "r" } });
    expect(parseSessions("[1]")).toEqual({});
    expect(parseSessions("oops")).toEqual({});
  });
});
