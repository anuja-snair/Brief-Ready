/**
 * Accounts used on this device, so "Switch account" can offer them in one click.
 * Only the name, email and how they signed in are kept, in this browser. Never a password.
 */
export interface KnownAccount {
  /** The account's user id, used to find its session on this device. */
  id?: string;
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
        && typeof item.name === "string" && (item.provider === "google" || item.provider === "email")
        && (item.id === undefined || typeof item.id === "string"))
      .map((item) => ({ id: item.id, email: item.email, name: item.name, provider: item.provider }))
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

/**
 * Sessions of accounts that are signed in on this device, so you can switch between them
 * without signing in again. These are the same tokens Supabase already keeps in this browser
 * for the open account; signing out of an account removes its entry.
 */
export interface StoredSession {
  access_token: string;
  refresh_token: string;
}

export const sessionsKey = "briefready-sessions-v1";

export function parseSessions(raw: string | null): Record<string, StoredSession> {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, StoredSession] => {
      const session = entry[1] as StoredSession | null;
      return Boolean(session) && typeof session?.access_token === "string" && typeof session?.refresh_token === "string";
    }));
  } catch {
    return {};
  }
}

export function loadSessions(): Record<string, StoredSession> {
  try { return parseSessions(window.localStorage.getItem(sessionsKey)); } catch { return {}; }
}

export function storeSession(userId: string, session: StoredSession | null): Record<string, StoredSession> {
  const all = loadSessions();
  if (session) all[userId] = { access_token: session.access_token, refresh_token: session.refresh_token };
  else delete all[userId];
  try { window.localStorage.setItem(sessionsKey, JSON.stringify(all)); } catch { /* fine */ }
  return all;
}
