/**
 * Accounts used on this device, so "Switch account" can offer them in one click.
 * Only the name, email and how they signed in are kept, in this browser. Never a password.
 */
export interface KnownAccount {
  email: string;
  name: string;
  provider: "google" | "email";
}

export const knownAccountsKey = "briefready-accounts-v1";
const maxAccounts = 5;

export function parseKnownAccounts(raw: string | null): KnownAccount[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list
      .filter((item): item is KnownAccount => Boolean(item) && typeof item.email === "string" && item.email.includes("@")
        && typeof item.name === "string" && (item.provider === "google" || item.provider === "email"))
      .slice(0, maxAccounts);
  } catch {
    return [];
  }
}

/** Most recent first; signing in again moves the account to the top. */
export function rememberAccount(list: KnownAccount[], account: KnownAccount): KnownAccount[] {
  const email = account.email.toLowerCase();
  return [account, ...list.filter((item) => item.email.toLowerCase() !== email)].slice(0, maxAccounts);
}

export function forgetAccount(list: KnownAccount[], email: string): KnownAccount[] {
  return list.filter((item) => item.email.toLowerCase() !== email.toLowerCase());
}

export function loadKnownAccounts(): KnownAccount[] {
  try { return parseKnownAccounts(window.localStorage.getItem(knownAccountsKey)); } catch { return []; }
}

export function saveKnownAccounts(list: KnownAccount[]): void {
  try { window.localStorage.setItem(knownAccountsKey, JSON.stringify(list)); } catch { /* fine */ }
}
