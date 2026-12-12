"use client";

import { loadSessions, storeSession } from "./known-accounts";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { briefsToMove, deleteAccountBriefs, loadAccountBriefs, mergeBriefs, saveAccountBriefs } from "./cloud";
import { historyKey, maxAccountBriefs, readHistory, sanitiseBrief, upsertBrief, type SavedBrief } from "./history";
import { accountsConfigured, getSupabase } from "./supabase";

/**
 * Where "My briefs" live.
 * - Guest: in this browser only (localStorage), exactly as before accounts existed.
 * - Signed in: in the user's private account. Changes are kept in this browser until the
 *   account confirms them, so a refresh or a dropped connection never loses work.
 */

export type SyncState = "guest" | "loading" | "saving" | "saved" | "offline" | "error";

export interface AccountUser {
  id: string;
  name: string;
  email: string;
  provider: "google" | "email";
}

const unsyncedKey = (userId: string) => `briefready-unsynced-${userId}`;
const moveDismissedKey = (userId: string) => `briefready-move-dismissed-${userId}`;

function userFrom(session: Session | null): AccountUser | null {
  const user = session?.user;
  if (!user) return null;
  const meta = user.user_metadata ?? {};
  const name = String(meta.full_name || meta.name || user.email || "Your account");
  const provider = user.app_metadata?.provider === "google" ? "google" : "email";
  return { id: user.id, name, email: user.email ?? "", provider };
}

function readUnsynced(userId: string): { briefs: SavedBrief[]; deletes: string[] } {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(unsyncedKey(userId)) ?? "null");
    if (!parsed || typeof parsed !== "object") return { briefs: [], deletes: [] };
    const briefs = Array.isArray(parsed.briefs) ? parsed.briefs.map(sanitiseBrief).filter(Boolean) as SavedBrief[] : [];
    const deletes = Array.isArray(parsed.deletes) ? parsed.deletes.filter((id: unknown) => typeof id === "string") : [];
    return { briefs, deletes };
  } catch {
    return { briefs: [], deletes: [] };
  }
}

function friendlyError(reason: unknown): string {
  const message = reason instanceof Error ? reason.message : String(reason ?? "");
  if (/relation .*briefs.* does not exist|schema cache/i.test(message)) return "The account database is not set up yet.";
  if (/jwt|token|session|401|403/i.test(message)) return "Your session has expired. Please sign in again.";
  return "Could not reach your account.";
}

export function useBriefStore() {
  const enabled = accountsConfigured();
  const [authReady, setAuthReady] = useState(!enabled);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [localBriefs, setLocalBriefs] = useState<SavedBrief[]>([]);
  const [localLoaded, setLocalLoaded] = useState(false);
  const [accountBriefs, setAccountBriefs] = useState<SavedBrief[]>([]);
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [sync, setSync] = useState<SyncState>("guest");
  const [syncMessage, setSyncMessage] = useState("");
  const [authError, setAuthError] = useState("");
  // Accounts with a session on this device, so the menu can switch between them.
  const [signedInIds, setSignedInIds] = useState<string[]>([]);
  const [moveDismissed, setMoveDismissed] = useState(false);
  const [moving, setMoving] = useState(false);

  const pending = useRef(new Map<string, SavedBrief>());
  const deletes = useRef(new Set<string>());
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushing = useRef(false);
  const userRef = useRef<AccountUser | null>(null);
  userRef.current = user;

  // Guest briefs, read once from this browser.
  useEffect(() => {
    setLocalBriefs(readHistory(window.localStorage));
    setLocalLoaded(true);
  }, []);
  useEffect(() => {
    if (!localLoaded) return;
    try { window.localStorage.setItem(historyKey, JSON.stringify(localBriefs)); } catch { /* storage full or blocked: keep working */ }
  }, [localBriefs, localLoaded]);

  // Sign-in state. The Google sign-in returns to this page and Supabase finishes it here.
  useEffect(() => {
    const client = getSupabase();
    if (!client) return;
    const params = new URLSearchParams(window.location.search);
    const failed = params.get("error_description") || params.get("error");
    if (failed) {
      setAuthError(`Sign-in did not finish: ${failed.replace(/\+/g, " ")}. Please try again.`);
      window.history.replaceState(null, "", window.location.pathname);
    }
    let active = true;
    const keep = (session: Session | null) => {
      if (session) setSignedInIds(Object.keys(storeSession(session.user.id, session)));
    };
    client.auth.getSession().then(({ data }) => {
      if (!active) return;
      keep(data.session);
      setUser(userFrom(data.session));
      setAuthReady(true);
    }).catch(() => {
      if (active) setAuthReady(true);
    });
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      // Keep this callback synchronous: Supabase recommends no awaits inside it.
      // Every new or refreshed session is kept, so switching back to this account needs no sign-in.
      keep(session);
      setUser((current) => {
        const next = userFrom(session);
        return current?.id === next?.id ? current : next;
      });
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const persistUnsynced = useCallback(() => {
    const current = userRef.current;
    if (!current) return;
    try {
      if (!pending.current.size && !deletes.current.size) window.localStorage.removeItem(unsyncedKey(current.id));
      else window.localStorage.setItem(unsyncedKey(current.id), JSON.stringify({ briefs: [...pending.current.values()], deletes: [...deletes.current] }));
    } catch { /* storage blocked: changes stay in memory until saved */ }
  }, []);

  const flush = useCallback(async (): Promise<boolean> => {
    const client = getSupabase();
    if (!client || !userRef.current) return true;
    if (flushTimer.current) {
      clearTimeout(flushTimer.current);
      flushTimer.current = null;
    }
    if (!pending.current.size && !deletes.current.size) {
      setSync("saved");
      return true;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSync("offline");
      setSyncMessage("You're offline. Changes are kept in this browser and will save when you're back online.");
      return false;
    }
    if (flushing.current) return false;
    flushing.current = true;
    const toSave = new Map(pending.current);
    const toDelete = [...deletes.current];
    setSync("saving");
    try {
      await saveAccountBriefs(client, [...toSave.values()]);
      await deleteAccountBriefs(client, toDelete);
      // Only clear what was sent; anything changed meanwhile goes in the next save.
      for (const [id, brief] of toSave) if (pending.current.get(id) === brief) pending.current.delete(id);
      for (const id of toDelete) deletes.current.delete(id);
      persistUnsynced();
      const left = pending.current.size + deletes.current.size;
      setSync(left ? "saving" : "saved");
      setSyncMessage("");
      if (left) flushTimer.current = setTimeout(() => void flush(), 300);
      return !left;
    } catch (reason) {
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      setSync(offline ? "offline" : "error");
      setSyncMessage(offline
        ? "You're offline. Changes are kept in this browser and will save when you're back online."
        : `${friendlyError(reason)} Your changes are kept in this browser and will be saved again shortly.`);
      flushTimer.current = setTimeout(() => void flush(), 10000);
      return false;
    } finally {
      flushing.current = false;
    }
  }, [persistUnsynced]);

  const scheduleFlush = useCallback(() => {
    persistUnsynced();
    setSync("saving");
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => void flush(), 700);
  }, [flush, persistUnsynced]);

  // Load the account's briefs whenever a different user signs in.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) {
      setAccountBriefs([]);
      setAccountLoaded(false);
      setSync("guest");
      setSyncMessage("");
      pending.current.clear();
      deletes.current.clear();
      return;
    }
    const client = getSupabase();
    if (!client) return;
    let active = true;
    setAccountLoaded(false);
    setSync("loading");
    try { setMoveDismissed(window.localStorage.getItem(moveDismissedKey(userId)) === "1"); } catch { setMoveDismissed(false); }
    // Switching straight from one account to another: the last account's unsaved changes
    // were already kept under its own id, so start clean for this one.
    pending.current.clear();
    deletes.current.clear();
    const unsynced = readUnsynced(userId);
    for (const brief of unsynced.briefs) pending.current.set(brief.id, brief);
    for (const id of unsynced.deletes) deletes.current.add(id);
    const removeDeleted = (list: SavedBrief[]) => list.filter((brief) => !deletes.current.has(brief.id));
    loadAccountBriefs(client).then((loaded) => {
      if (!active) return;
      setAccountBriefs(removeDeleted(mergeBriefs(loaded, unsynced.briefs)));
      setAccountLoaded(true);
      if (pending.current.size || deletes.current.size) void flush();
      else setSync("saved");
    }).catch((reason) => {
      if (!active) return;
      // Still usable: show what this browser has kept, and keep trying.
      setAccountBriefs(removeDeleted(mergeBriefs([], unsynced.briefs)));
      setAccountLoaded(true);
      const offline = !navigator.onLine;
      setSync(offline ? "offline" : "error");
      setSyncMessage(offline ? "You're offline, so your account's briefs can't load yet." : `${friendlyError(reason)} Showing only what this browser has kept.`);
    });
    return () => { active = false; };
  }, [userId, flush]);

  // Retry when the connection comes back, and warn before closing with unsaved changes.
  useEffect(() => {
    const online = () => {
      if (!userRef.current) return;
      if (!accountLoaded) return;
      void flush();
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (userRef.current && (pending.current.size || deletes.current.size)) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [flush, accountLoaded]);

  const save = useCallback((brief: SavedBrief) => {
    if (userRef.current) {
      setAccountBriefs((list) => upsertBrief(list, brief, maxAccountBriefs));
      pending.current.set(brief.id, brief);
      deletes.current.delete(brief.id);
      scheduleFlush();
    } else {
      setLocalBriefs((list) => upsertBrief(list, brief));
    }
  }, [scheduleFlush]);

  const remove = useCallback((id: string) => {
    if (userRef.current) {
      setAccountBriefs((list) => list.filter((brief) => brief.id !== id));
      pending.current.delete(id);
      deletes.current.add(id);
      scheduleFlush();
    } else {
      setLocalBriefs((list) => list.filter((brief) => brief.id !== id));
    }
  }, [scheduleFlush]);

  const removeAll = useCallback(() => {
    if (userRef.current) {
      setAccountBriefs((list) => {
        for (const brief of list) deletes.current.add(brief.id);
        return [];
      });
      pending.current.clear();
      scheduleFlush();
    } else {
      setLocalBriefs([]);
    }
  }, [scheduleFlush]);

  const signIn = useCallback(async (loginHint?: string) => {
    const client = getSupabase();
    if (!client) return;
    setAuthError("");
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      // Always show Google's account chooser, so switching accounts is possible.
      options: { redirectTo: `${window.location.origin}${window.location.pathname}`, queryParams: loginHint ? { login_hint: loginHint } : { prompt: "select_account" } },
    });
    if (error) setAuthError("Couldn't start Google sign-in. Check your connection and try again.");
  }, []);

  /**
   * Switch to another account that is signed in on this device. Saves this account's changes
   * first. Returns "ok", "unsaved" (changes couldn't be saved yet) or "sign-in" (that account
   * needs to sign in again).
   */
  const switchTo = useCallback(async (accountId: string): Promise<"ok" | "unsaved" | "sign-in"> => {
    const client = getSupabase();
    if (!client) return "sign-in";
    if (userRef.current?.id === accountId) return "ok";
    const tokens = loadSessions()[accountId];
    if (!tokens) return "sign-in";
    if (!(await flush())) return "unsaved";
    const { data, error } = await client.auth.setSession(tokens);
    if (error || !data.session) {
      setSignedInIds(Object.keys(storeSession(accountId, null)));
      return "sign-in";
    }
    return "ok";
  }, [flush]);

  /** Email and password sign-in. Returns a message to show, or "" when signed in. */
  const signInWithEmail = useCallback(async (email: string, password: string): Promise<string> => {
    const client = getSupabase();
    if (!client) return "Accounts aren't set up on this server.";
    setAuthError("");
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return "";
    if (/confirm/i.test(error.message)) return "Confirm your email first: open the link we sent you, then sign in.";
    if (/invalid/i.test(error.message)) return "That email and password don't match an account. Check them, or create an account.";
    return "Couldn't sign in right now. Check your connection and try again.";
  }, []);

  /** Creates an account. Returns { message, signedIn }: signedIn is false when the email has to be confirmed first. */
  const signUpWithEmail = useCallback(async (name: string, email: string, password: string): Promise<{ message: string; signedIn: boolean }> => {
    const client = getSupabase();
    if (!client) return { message: "Accounts aren't set up on this server.", signedIn: false };
    setAuthError("");
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}${window.location.pathname}` },
    });
    if (error) {
      if (/registered|exists/i.test(error.message)) return { message: "There's already an account with this email. Sign in instead.", signedIn: false };
      if (/password/i.test(error.message)) return { message: "Choose a longer password: at least 8 characters.", signedIn: false };
      return { message: "Couldn't create the account right now. Check your connection and try again.", signedIn: false };
    }
    // An existing email comes back with no identities, so nobody learns which emails have accounts.
    if (data.user && !data.user.identities?.length) return { message: "There's already an account with this email. Sign in instead.", signedIn: false };
    if (!data.session) return { message: `Almost done: open the link we sent to ${email.trim()} to confirm it, then sign in.`, signedIn: false };
    return { message: "", signedIn: true };
  }, []);

  /** Returns false when changes could not be saved first; pass force to sign out anyway. */
  const signOut = useCallback(async (force = false): Promise<boolean> => {
    const client = getSupabase();
    if (!client) return true;
    const saved = await flush();
    if (!saved && !force) return false;
    const leaving = userRef.current?.id;
    await client.auth.signOut({ scope: "local" }).catch(() => undefined);
    if (leaving) setSignedInIds(Object.keys(storeSession(leaving, null)));
    setUser(null);
    return true;
  }, [flush]);

  const toMove = user && accountLoaded ? briefsToMove(localBriefs, accountBriefs) : [];

  const moveLocal = useCallback(async (): Promise<number> => {
    const client = getSupabase();
    if (!client || !userRef.current) return 0;
    const moving = briefsToMove(localBriefs, accountBriefs);
    setMoving(true);
    try {
      // Saving by id means moving twice never creates copies.
      await saveAccountBriefs(client, moving);
      setAccountBriefs((list) => mergeBriefs(list, moving));
      setLocalBriefs([]);
      return moving.length;
    } finally {
      setMoving(false);
    }
  }, [localBriefs, accountBriefs]);

  const dismissMove = useCallback(() => {
    setMoveDismissed(true);
    try { if (userRef.current) window.localStorage.setItem(moveDismissedKey(userRef.current.id), "1"); } catch { /* fine */ }
  }, []);

  const briefs = user ? accountBriefs : localBriefs;
  const ready = localLoaded && authReady && (!user || accountLoaded);

  return {
    enabled,
    ready,
    user,
    briefs,
    localBriefs,
    sync,
    syncMessage,
    authError,
    clearAuthError: () => setAuthError(""),
    save,
    remove,
    removeAll,
    signIn,
    signInWithEmail,
    signUpWithEmail,
    signOut,
    switchTo,
    flush,
    signedInIds,
    toMove,
    moveDismissed,
    moving,
    moveLocal,
    dismissMove,
  };
}
