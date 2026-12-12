"use client";

import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  FileText,
  HelpCircle,
  History as HistoryIcon,
  LoaderCircle,
  LogIn,
  LogOut,
  MessageCircle,
  Eye,
  EyeOff,
  RotateCcw,
  X,
  Trash2,
  UserRound,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildQuestions, decisionChecklist, detectPii, rulesOnlyAnalysis } from "@/lib/rules";
import { mergeClientReply } from "@/lib/reply-merge";
import { formatWhen, newBriefId, statusOf, titleFromRequest, type SavedBrief } from "@/lib/history";
import { useBriefStore } from "@/lib/use-brief-store";
import { forgetAccount, loadKnownAccounts, rememberAccount, saveKnownAccounts, type KnownAccount } from "@/lib/known-accounts";
import { addVersion, causeLabel, compareRows, type BriefVersion } from "@/lib/versions";
import { clientLanguages, detectLanguage, forProduct, formatDateIn, isClientLanguage, languageName, needsEnglish, wording, type ClientLanguage } from "@/lib/language";
import { briefMessage, briefSections, entriesFor, formatDate, hasDecision, questionsMessage, textsToShowInEnglish, textsToTranslate, titleOf, translationKey, valueIn, valuesFor, type BriefView } from "@/lib/messages";
import type { AnalysisResult, BriefPoint, PointCategory, PointLabel } from "@/lib/types";

const openKey = "briefready-open-v1";
const guestKey = "briefready-guest-v1";

const sampleRequest = "Build a modern website quickly for my bakery. Need online ordering and a gallery. Budget 20k.";

const defaultSuggestions: Record<string, { options: string[]; followup: string; reason: string }> = {
  scope: { options: ["5 pages", "8 pages", "12 pages"], followup: "How many main sections should a visitor need?", reason: "A small first version is easier to estimate and expand." },
  platform: { options: ["Mobile-friendly website", "Responsive web app"], followup: "How will most people open this?", reason: "A link-based experience avoids app-store setup." },
  content: { options: ["Client supplies content", "Use placeholder content"], followup: "Who can provide the first draft and images?", reason: "Content readiness often determines the delivery date." },
  deadline: { options: ["4 weeks", "6 weeks"], followup: "Is there a launch event or date to work backwards from?", reason: "A date should be confirmed before a delivery plan is agreed." },
  budget: { options: ["₹25,000", "₹50,000"], followup: "Should the budget include hosting and ongoing costs?", reason: "The range is a planning prompt, not a quote." },
  feature: { options: ["Email notifications", "Admin dashboard"], followup: "What should happen after a customer places an order?", reason: "This narrows the first release to a clear workflow." },
  integration: { options: ["UPI and cards", "Payment link"], followup: "How do customers usually prefer to pay?", reason: "Payment setup can affect platform choice and cost." },
  domain: { options: ["Client provides domain", "Include setup help"], followup: "Do you already own a domain name?", reason: "Ownership and renewal costs need a clear owner." },
  acceptance: { options: ["Tested on mobile and desktop", "Client approval against checklist"], followup: "What would you need to see to approve the work?", reason: "A simple acceptance check prevents subjective sign-off." },
  style: { options: ["Use existing brand", "Create a simple visual direction"], followup: "Can you share a site or brand you like?", reason: "A concrete reference makes visual feedback actionable." },
  goal: { options: ["Generate enquiries", "Sell products online"], followup: "What is the most important action for a visitor?", reason: "A clear primary outcome helps keep scope focused." },
  deliverable: { options: ["Website plus handover", "Website plus training"], followup: "What should be handed over when the work is done?", reason: "Handover expectations belong in the agreed scope." },
};


function copyText(text: string) {
  return navigator.clipboard.writeText(text);
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function pointValue(point: BriefPoint): string {
  if (point.label === "Missing" || point.label === "Unclear") return "To be confirmed";
  return point.editedValue || point.point;
}

export default function Home() {
  const [requestText, setRequestText] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [selectedQuote, setSelectedQuote] = useState("");
  const [selectedSource, setSelectedSource] = useState<BriefPoint["source"]>("request");
  const [replyText, setReplyText] = useState("");
  // Every reply merged so far, so quotes from earlier replies can still be checked after the box is cleared.
  const [replyHistory, setReplyHistory] = useState<string[]>([]);
  // Every saved state of the open brief (see lib/versions.ts).
  const [versions, setVersions] = useState<BriefVersion[]>([]);
  const [compareA, setCompareA] = useState<number | null>(null);
  const [compareB, setCompareB] = useState<number | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<number | null>(null);
  // Which language the client questions are copied in; defaults to the language the client wrote in.
  const [messageChoice, setMessageChoice] = useState<ClientLanguage | null>(null);
  // Which language the agreed brief is shown, copied and printed in.
  const [briefChoice, setBriefChoice] = useState<ClientLanguage | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translationNote, setTranslationNote] = useState("");
  const [translationRetry, setTranslationRetry] = useState(0);
  const translationTried = useRef(new Set<string>());
  // English lines beside the client's words, for users who don't read the client's language.
  const [showEnglish, setShowEnglish] = useState(true);
  const replySource = [...replyHistory, replyText].join("\n");
  const [helperPointId, setHelperPointId] = useState<string | null>(null);
  const [helperAnswer, setHelperAnswer] = useState("");
  const [copied, setCopied] = useState("");

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [typingPointId, setTypingPointId] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [replyNotice, setReplyNotice] = useState("");

  const [scrollTarget, setScrollTarget] = useState<string | null>(null);

  // Each step is its own screen; start every screen at the top unless a section was asked for.
  useEffect(() => {
    if (scrollTarget) return;
    window.scrollTo({ top: 0 });
    // Runs on step changes only; a pending section scroll is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  useEffect(() => {
    if (!scrollTarget) return;
    const timer = setTimeout(() => {
      document.getElementById(scrollTarget)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setScrollTarget(null);
    }, 80);
    return () => clearTimeout(timer);
  }, [scrollTarget, step]);

  // "My briefs": in this browser for guests, in the private account when signed in.
  const store = useBriefStore();
  const history = store.briefs;
  const historyRef = useRef(history);
  historyRef.current = history;
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [view, setView] = useState<"steps" | "history" | "versions">("steps");
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  // Keep the open brief up to date in the list as it changes.
  useEffect(() => {
    if (!currentId || !result || !store.ready) return;
    const existing = historyRef.current.find((item) => item.id === currentId);
    store.save({
      id: currentId,
      title: existing?.title ?? titleFromRequest(requestText),
      createdAt: existing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      requestText,
      result,
      replyHistory,
      versions,
    });
    // requestText is saved with the result it produced, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, replyHistory, versions, currentId]);

  // Edits are grouped: a version is saved once the user pauses for a moment, not on every click.
  useEffect(() => {
    if (!result) return;
    const points = result.points;
    const timer = setTimeout(() => setVersions((list) => list.length ? addVersion(list, points, "edit") : list), 2500);
    return () => clearTimeout(timer);
  }, [result]);

  // Remember which brief and step are open, so a refresh (or returning from Google sign-in) comes back to it.
  const restored = useRef(false);
  useEffect(() => {
    if (!store.ready || restored.current) return;
    restored.current = true;
    try {
      const open = JSON.parse(window.localStorage.getItem(openKey) ?? "null");
      const brief = open && (history.find((item) => item.id === open.id) ?? store.localBriefs.find((item) => item.id === open.id));
      if (brief) {
        openBrief(brief);
        if (brief.result && (open.step === 2 || open.step === 3)) setStep(open.step);
      }
    } catch { /* nothing to restore */ }
    // Runs once, when the saved briefs are first available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.ready]);
  useEffect(() => {
    if (!restored.current) return;
    try {
      if (currentId) window.localStorage.setItem(openKey, JSON.stringify({ id: currentId, step }));
      else window.localStorage.removeItem(openKey);
    } catch { /* fine */ }
  }, [currentId, step]);

  // Signing out closes the open brief: it stays safe in the account, not in this browser.
  const signedInId = store.user?.id ?? null;
  const previousUser = useRef<string | null>(null);
  useEffect(() => {
    // Switching straight to another account: its own briefs, not this one's open brief.
    if (previousUser.current && signedInId && previousUser.current !== signedInId) clearDraft();
    if (previousUser.current && !signedInId) {
      clearDraft();
      setGuestChosen(false);
      try { window.localStorage.removeItem(guestKey); } catch { /* fine */ }
      setCopied("Signed out. Your briefs are safe in your account.");
    }
    previousUser.current = signedInId;
    // clearDraft only resets local state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedInId]);

  // The welcome screen: sign in with Google, or carry on as a guest (remembered in this browser).
  const [guestChosen, setGuestChosen] = useState<boolean | null>(null);
  useEffect(() => {
    try { setGuestChosen(window.localStorage.getItem(guestKey) === "1"); } catch { setGuestChosen(true); }
  }, []);
  function continueAsGuest() {
    setGuestChosen(true);
    try { window.localStorage.setItem(guestKey, "1"); } catch { /* fine */ }
  }
  /** The sign-in page: from the Guest menu, after signing out of the last account, or "Add another account". */
  function openSignIn(choosing = false) {
    setGuestChosen(false);
    setChoosingAccount(choosing && knownAccounts.length > 0);
    setAuthMessage("");
    try { window.localStorage.removeItem(guestKey); } catch { /* fine */ }
  }

  // Accounts used on this device, offered by "Switch account".
  const [knownAccounts, setKnownAccounts] = useState<KnownAccount[]>([]);
  const [choosingAccount, setChoosingAccount] = useState(false);
  // "Add another account" shows the sign-in page while the current account stays signed in.
  const [addingAccount, setAddingAccount] = useState(false);
  const isSignedIn = (account: KnownAccount) => Boolean(account.id && store.signedInIds.includes(account.id));
  const otherSignedIn = knownAccounts.filter((account) => isSignedIn(account) && account.id !== store.user?.id);
  useEffect(() => { setKnownAccounts(loadKnownAccounts()); }, []);
  const signedInUser = store.user;
  useEffect(() => {
    if (!signedInUser?.email) return;
    setKnownAccounts((list) => {
      const next = rememberAccount(list, { id: signedInUser.id, email: signedInUser.email, name: signedInUser.name, provider: signedInUser.provider });
      saveKnownAccounts(next);
      return next;
    });
    setAddingAccount(false);
  }, [signedInUser?.id, signedInUser?.email, signedInUser?.name, signedInUser?.provider]);
  const passwordInput = useRef<HTMLInputElement>(null);

  /** Open another account: instantly if it is still signed in on this device, otherwise sign in to it. */
  async function chooseAccount(account: KnownAccount) {
    accountMenu.current?.removeAttribute("open");
    if (account.id && isSignedIn(account)) {
      const outcome = await store.switchTo(account.id);
      if (outcome === "ok") { setAddingAccount(false); setGuestChosen(false); return; }
      if (outcome === "unsaved") { setCopied("Your changes haven't saved yet, so you're still in this account. Try again in a moment."); return; }
      setCopied(`${account.name} needs to sign in again.`);
    }
    if (store.user) setAddingAccount(true);
    else setGuestChosen(false);
    if (account.provider === "google") { void store.signIn(account.email); return; }
    setChoosingAccount(false);
    setAuthMode("signin");
    setAuthEmail(account.email);
    setAuthPassword("");
    setAuthMessage("");
    window.setTimeout(() => passwordInput.current?.focus(), 0);
  }

  function forgetKnown(email: string) {
    const next = forgetAccount(knownAccounts, email);
    setKnownAccounts(next);
    saveKnownAccounts(next);
    if (!next.length) setChoosingAccount(false);
  }

  // Email and password, as well as Google.
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const emailLooksRight = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail.trim());
  const canSubmitAuth = emailLooksRight && authPassword.length >= (authMode === "signup" ? 8 : 1) && (authMode === "signin" || authName.trim().length > 0) && !authBusy;

  async function submitAuth(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmitAuth) return;
    setAuthBusy(true);
    setAuthMessage("");
    try {
      if (authMode === "signin") {
        setAuthMessage(await store.signInWithEmail(authEmail, authPassword));
      } else {
        const { message } = await store.signUpWithEmail(authName, authEmail, authPassword);
        setAuthMessage(message);
        if (message && !/already/.test(message)) { setAuthMode("signin"); setAuthPassword(""); }
      }
    } finally {
      setAuthBusy(false);
    }
  }

  /** Sign in to one more account; the current one stays signed in on this device. */
  async function addAccount() {
    accountMenu.current?.removeAttribute("open");
    await store.flush();
    setChoosingAccount(false);
    setAuthMode("signin");
    setAuthEmail("");
    setAuthPassword("");
    setAuthMessage("");
    setAddingAccount(true);
  }

  const showWelcome = store.enabled && store.ready && (addingAccount || (guestChosen === false && !store.user));
  const waiting = store.enabled && (guestChosen === null || !store.ready) && !store.user;

  // Close the account menu when clicking anywhere else.
  const accountMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      const menu = accountMenu.current;
      if (menu?.open && !menu.contains(event.target as Node)) menu.removeAttribute("open");
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  /** Signs out of this account only. Another account still signed in on this device opens instead. */
  async function signOut(force = false) {
    const next = otherSignedIn[0];
    const done = await store.signOut(force);
    setConfirmSignOut(!done);
    if (!done) return;
    if (next?.id && (await store.switchTo(next.id)) === "ok") {
      setCopied(`Signed out. Now using ${next.name}.`);
      return;
    }
    openSignIn(true);
  }

  async function moveBriefs() {
    try {
      const moved = await store.moveLocal();
      setCopied(moved ? `Moved ${moved} ${moved === 1 ? "brief" : "briefs"} into your account` : "Those briefs are already in your account");
    } catch {
      setCopied("Couldn't move the briefs right now. They're still safe in this browser; try again.");
    }
  }

  function openBrief(brief: SavedBrief) {
    analysisRun.current += 1;
    setLoading(false);
    setRequestText(brief.requestText);
    setResult(brief.result);
    setReplyHistory(brief.replyHistory);
    // Briefs saved before version history start with their current state as version 1.
    setVersions(brief.versions.length ? brief.versions : brief.result ? addVersion([], brief.result.points, "review", "", brief.updatedAt) : []);
    setConfirmRestore(null);
    setMessageChoice(null);
    setBriefChoice(null);
    setTranslationNote("");
    setCurrentId(brief.id);
    setNotice("");
    setReplyNotice("");
    setReplyText("");
    setSelectedQuote("");
    setView("steps");
    setStep(brief.result ? 2 : 1);
  }

  function openMyBriefs(open: boolean) {
    setView(open ? "history" : "steps");
    setConfirmDeleteAll(false);
    setConfirmDeleteId(null);
  }

  /** Opens a saved brief straight on its version history. */
  function openVersions(brief: SavedBrief) {
    openBrief(brief);
    if (brief.result) setView("versions");
  }

  function deleteBrief(id: string) {
    setConfirmDeleteId(null);
    store.remove(id);
    if (id === currentId) clearDraft(true);
    setCopied("Brief deleted");
  }

  function deleteAllBriefs() {
    store.removeAll();
    setConfirmDeleteAll(false);
    clearDraft(true);
    setCopied(store.user ? "All briefs deleted from your account" : "All briefs deleted from this browser");
  }

  const points = result?.points ?? [];
  const clientLanguage: ClientLanguage = result?.language ?? "en";
  const messageLanguage: ClientLanguage = messageChoice ?? clientLanguage;
  const briefLanguage: ClientLanguage = briefChoice ?? clientLanguage;
  const briefView: BriefView = { language: briefLanguage, clientLanguage, translations: result?.translations };
  const questions = useMemo(() => buildQuestions(points), [points]);
  const assumptions = points.filter((point) => point.label === "Assumed");
  const unresolvedCount = points.filter((point) => point.label === "Missing" || point.label === "Unclear").length;
  const allAssumptionsVerified = assumptions.every((point) => point.verified);
  const signoffReady = Boolean(result) && unresolvedCount === 0 && allAssumptionsVerified;
  const pii = detectPii(requestText);
  const resolvedFor = (category: string) => points.filter((point) => point.category === category && (point.label === "Confirmed" || point.label === "Assumed"));
  const valueFor = (category: string) => resolvedFor(category).map((point) => point.editedValue || point.point).join("; ") || "To be confirmed";
  const sourceText = selectedSource === "client reply" ? replySource : requestText;
  const selectedIndex = selectedQuote ? sourceText.indexOf(selectedQuote) : -1;

  // A review that finishes after the user has started a new brief or opened another one is ignored.
  const analysisRun = useRef(0);

  async function analyze() {
    if (!requestText.trim()) {
      setError("Paste a project request to begin.");
      return;
    }
    // "asdf" or "hi" can't be reviewed: ask for the real message rather than invent a brief.
    if (requestText.trim().split(/\s+/).length < 3 || requestText.replace(/[^\p{L}]/gu, "").length < 10) {
      setError("That's too short to review. Paste the client's full message, at least a sentence about what they want built.");
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    // Indian-language text can be encoded in more than one way; one form keeps quotes matching exactly.
    const text = requestText.normalize("NFC");
    if (text !== requestText) setRequestText(text);
    const language = detectLanguage(text);
    const languageNote = language === "en" ? "" : ` Written in ${languageName[language]}: the brief is in English and quotes keep the client's own words.`;
    // A changed request is a new brief: never overwrite the one that was open.
    const openSaved = history.find((item) => item.id === currentId);
    const sameBrief = Boolean(currentId) && (!openSaved || openSaved.requestText.normalize("NFC") === text);
    const briefId = sameBrief && currentId ? currentId : newBriefId();
    if (!sameBrief) {
      setReplyHistory([]);
      setReplyText("");
    }
    const recordReview = (points: BriefPoint[]) => setVersions((list) => addVersion(sameBrief ? list : [], points, "review"));
    const run = ++analysisRun.current;
    const stale = () => run !== analysisRun.current;
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error("Analysis service is unavailable. Showing a rules-only review instead.");
      const reply = await response.json() as AnalysisResult;
      if (stale()) return;
      const next = { ...reply, language: isClientLanguage(reply.language) ? reply.language : language };
      setResult(next);
      recordReview(next.points);
      setCurrentId(briefId);
      setStep(2);
      setNotice(next.usedFallback
        ? `Reviewed with the built-in rules only, because ${next.fallbackReason ?? "the AI service was unavailable"}.${language === "en" ? "" : " The built-in rules only read part of a request that isn't in English, so ask the client about anything marked missing."}`
        : `Every stated point passed the quote check.${languageNote}`);
    } catch (reason) {
      if (stale()) return;
      const fallback = { ...rulesOnlyAnalysis(text), language };
      setResult(fallback);
      recordReview(fallback.points);
      setCurrentId(briefId);
      setStep(2);
      setNotice("Reviewed with the built-in rules only, because the review service could not be reached.");
      setError(reason instanceof Error ? reason.message : "Analysis could not be completed.");
    } finally {
      if (!stale()) setLoading(false);
    }
  }

  function updatePoint(id: string, update: Partial<BriefPoint>) {
    setResult((current) => current ? {
      ...current,
      points: current.points.map((point) => {
        if (point.id !== id) return point;
        const next = { ...point, ...update };
        if (point.label === "Assumed" && update.label === "Confirmed") next.label = "Assumed";
        if (point.label === "Assumed" && update.editedValue !== undefined && update.editedValue !== point.editedValue) next.verified = false;
        if (next.label === "Confirmed") {
          const sourceText = next.source === "client reply" ? replySource : requestText;
          if (!next.quotedSpan || !sourceText.includes(next.quotedSpan)) {
            next.label = "Unclear";
            next.rationale = "A Confirmed point needs an exact quote from its source.";
          }
        }
        return next;
      }),
    } : current);
  }

  function acceptAssumption(point: BriefPoint, value: string, reason: string) {
    updatePoint(point.id, {
      label: "Assumed",
      editedValue: value,
      source: "assumption",
      quotedSpan: "",
      rationale: reason,
      verified: false,
    });
  }

  function applyGuidedAnswer(point: BriefPoint, defaults: (typeof defaultSuggestions)[string]) {
    const answer = helperAnswer.trim();
    if (!answer) return;
    const pageCount = answer.match(/\b\d+\s*(?:pages?|screens?)?\b/i)?.[0];
    const selected = point.category === "scope" && pageCount
      ? `${pageCount} pages`
      : point.category === "deadline" && /\b\d+\s*(?:days?|weeks?|months?)\b|\b(?:by|before|on)\s+\w+/i.test(answer)
        ? answer
        : point.category === "platform" && /\b(link|browser|whatsapp|url)\b/i.test(answer)
          ? "Mobile-friendly website"
          : point.category === "content" && /\b(i|we|client)\s+(?:will|can)\s+(?:send|provide|write|supply)/i.test(answer)
            ? "Client supplies content"
            : defaults.options.find((option) => option.toLowerCase().includes(answer.toLowerCase())) ?? defaults.options[0];
    acceptAssumption(point, selected, `${defaults.reason} Follow-up answer: ${answer}`);
    setHelperPointId(null);
    setHelperAnswer("");
  }

  function mergeReply() {
    if (!result || !replyText.trim()) return;
    // The same reply pasted twice must not be read again against the questions that are left.
    const normalise = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
    if (replyHistory.some((earlier) => normalise(earlier) === normalise(replyText))) {
      setReplyNotice("This reply was already added to the brief. Paste the client's new reply instead.");
      return;
    }
    // Numbered answers ("2. Six pages") map to the questions in the order they were last sent,
    // even if answering some of them has since renumbered the list on screen.
    const currentOrder = questions.map((question) => result.points.find((point) => point.id === question.pointId)?.category ?? "other");
    const order = result.sentOrder?.length ? result.sentOrder : currentOrder;
    const updated = mergeClientReply(result.points, replyText, order);
    const changed = updated.filter((point, index) => point.label !== result.points[index]?.label || point.quotedSpan !== result.points[index]?.quotedSpan).length;
    if (!changed) {
      setReplyNotice("Nothing in the reply answered an open item, so the brief is unchanged. Check the reply, or answer the items yourself in Review.");
      return;
    }
    setResult({ ...result, points: updated });
    setVersions((list) => addVersion(addVersion(list, result.points, "edit"), updated, "reply", replyText));
    setReplyHistory((history) => [...history, replyText]);
    setReplyText("");
    setReplyNotice("");
    const stillOpen = updated.filter((point) => point.label === "Missing" || point.label === "Unclear").length;
    const toTick = updated.filter((point) => point.label === "Assumed" && !point.verified).length;
    const summary = `Updated ${changed} ${changed === 1 ? "item" : "items"} from the client's reply. Each one quotes the reply.`;
    if (stillOpen || toTick) {
      // Show what changed and what is still open.
      setNotice(`${summary} ${stillOpen ? `${stillOpen} still open.` : `${toTick} ${toTick === 1 ? "suggestion" : "suggestions"} to tick.`}`);
      setStep(2);
    } else {
      setCopied("Everything is answered. Your agreed brief is ready.");
      setScrollTarget("agreed");
    }
  }

  function briefText(format: "markdown" | "email" | "whatsapp", kind: "draft" | "agreed" = "agreed") {
    return briefMessage(points, kind, format, new Date(), kind === "agreed" ? briefView : undefined);
  }

  // English for the client's words: shown beside them in the app, and used for the English copy of the brief.
  const translationsWanted = [...new Set([
    ...(signoffReady ? textsToTranslate(points, briefView) : []),
    ...(showEnglish && clientLanguage !== "en" && result ? textsToShowInEnglish(points, requestText, result.translations) : []),
  ])];
  const pendingTranslations = translationsWanted.filter((text) => !translationTried.current.has(text)).slice(0, 30);
  const pendingKey = pendingTranslations.join("\u0000");
  useEffect(() => {
    if (!pendingTranslations.length || translating) return;
    pendingTranslations.forEach((text) => translationTried.current.add(text));
    setTranslating(true);
    setTranslationNote("");
    fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texts: pendingTranslations, language: clientLanguage }) })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(String(response.status))))
      .then((data: { translations?: (string | null)[]; unsure?: boolean[]; reason?: string }) => {
        const found: Record<string, string> = {};
        const check: string[] = [];
        pendingTranslations.forEach((text, index) => {
          const value = data.translations?.[index];
          if (!value) return;
          found[text] = value;
          if (data.unsure?.[index]) check.push(`“${value}” (from “${text}”)`);
        });
        if (Object.keys(found).length) setResult((current) => current ? { ...current, translations: { ...current.translations, ...found } } : current);
        if (Object.keys(found).length < pendingTranslations.length) setTranslationNote(data.reason ? `Translation is not available right now (${data.reason}).` : "Some items could not be translated.");
        else if (check.length) setTranslationNote(`Please check ${check.length === 1 ? "this translation" : "these translations"}: ${check.join("; ")}.`);
      })
      .catch(() => setTranslationNote("The translation service could not be reached."))
      .finally(() => setTranslating(false));
    // pendingKey and the retry count decide when to ask; the rest is read fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, translationRetry]);
  // The English brief is only offered fully in English: while anything is untranslated, it is held back.
  const englishIncomplete = signoffReady && briefLanguage === "en" && textsToTranslate(points, briefView).length > 0;
  /** The English for some of the client's words, if it is wanted and available. */
  function englishFor(text: string): string | undefined {
    if (!showEnglish || clientLanguage === "en" || !text || !needsEnglish(text)) return undefined;
    return result?.translations?.[translationKey(text)];
  }
  function EnglishLine({ text, label = "In English" }: { text: string; label?: string }) {
    if (!showEnglish || clientLanguage === "en" || !text || !needsEnglish(text)) return null;
    const english = englishFor(text);
    return <span className="in-english">{label}: {english ?? (translating ? "translating…" : "not translated yet")}</span>;
  }
  function retryTranslation() {
    translationsWanted.forEach((text) => translationTried.current.delete(text));
    setTranslationNote("");
    setTranslationRetry((count) => count + 1);
  }

  async function copyQuestions(format: "email" | "whatsapp") {
    await copyText(questionsMessage(points, questions, format, messageLanguage));
    const order = questions.map((question) => points.find((point) => point.id === question.pointId)?.category ?? "other");
    setResult((current) => current ? { ...current, sentOrder: order } : current);
    const inLanguage = messageLanguage === "en" ? "" : ` in ${languageName[messageLanguage]}`;
    setCopied(format === "email" ? `Email copied${inLanguage}, ready to paste` : `WhatsApp message copied${inLanguage}, ready to paste`);
  }

  async function exportBrief(format: "markdown" | "email" | "whatsapp") {
    if (!signoffReady || englishIncomplete) return;
    const text = briefText(format);
    if (format === "markdown") {
      const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `briefready-agreed-brief${briefLanguage === "en" ? "" : `-${briefLanguage}`}.md`;
      anchor.click();
      URL.revokeObjectURL(url);
      setCopied("Markdown brief downloaded");
      return;
    }
    await copyText(text);
    setCopied(`${format === "email" ? "Email" : "WhatsApp"} brief copied`);
  }

  async function copyDraftBrief() {
    await copyText(briefMessage(points, "draft", "text"));
    setCopied("Draft brief copied");
  }

  function answerOpenPoint(point: BriefPoint) {
    const value = (answers[point.id] ?? "").trim();
    if (!value) return;
    acceptAssumption(point, value, "Entered by the user.");
    setAnswers((current) => ({ ...current, [point.id]: "" }));
    setTypingPointId(null);
  }

  function restoreVersion(version: BriefVersion) {
    if (!result) return;
    // Keep any unsaved edits as their own version first, then add the restored state on top.
    const before = addVersion(versions, result.points, "edit");
    const after = addVersion(before, version.points, "restore", `Version ${version.number}`);
    setVersions(after);
    setResult({ ...result, points: structuredClone(version.points) });
    setConfirmRestore(null);
    if (after === before) {
      setConfirmRestore(null);
      setCopied(`Version ${version.number} is the same as the current brief, so nothing changed.`);
      return;
    }
    const current = after.at(-1)?.number ?? version.number;
    setCompareA(version.number === current ? null : before.at(-1)?.number ?? null);
    setCompareB(current);
    setCopied(`Restored version ${version.number}. The brief before it is still in the history.`);
  }

  function clearDraft(keepView = false) {
    // Starts a fresh brief; saved briefs stay in "My briefs".
    analysisRun.current += 1;
    setLoading(false);
    setCurrentId(null);
    setReplyHistory([]);
    setVersions([]);
    setConfirmRestore(null);
    setMessageChoice(null);
    setBriefChoice(null);
    setTranslationNote("");
    if (!keepView || view === "versions") setView("steps");
    setStep(1);
    setRequestText("");
    setResult(null);
    setNotice("");
    setReplyNotice("");
    setError("");
    setReplyText("");
    setSelectedQuote("");
    setSelectedSource("request");
  }


  const titleFor = (point: BriefPoint) => forProduct(point.category === "exclusion" ? "Not included" : decisionChecklist.find((item) => item.category === point.category)?.title ?? point.point, points);
  const openPoints = points.filter((point) => point.label === "Unclear" || point.label === "Missing");
  const confirmedPoints = points.filter((point) => point.label === "Confirmed");
  const deliverablePoints = confirmedPoints.filter((point) => point.category === "deliverable" || point.category === "feature");

  // The client's message, painted like a page marked with highlighters:
  // stated phrases in mint, vague phrases in yellow (yellow wins where they overlap).
  const segments = useMemo(() => {
    const tones: string[] = new Array(requestText.length).fill("");
    const paint = (label: PointLabel, tone: string) => {
      for (const point of points) {
        if (point.label !== label || point.source !== "request" || !point.quotedSpan) continue;
        const start = requestText.indexOf(point.quotedSpan);
        if (start < 0) continue;
        for (let index = start; index < start + point.quotedSpan.length; index += 1) tones[index] = tone;
      }
    };
    paint("Confirmed", "stated");
    paint("Unclear", "vague");
    const activeStart = selectedSource === "request" && selectedQuote ? requestText.indexOf(selectedQuote) : -1;
    const runs: { text: string; tone: string; active: boolean }[] = [];
    for (let index = 0; index < requestText.length; index += 1) {
      const active = activeStart >= 0 && index >= activeStart && index < activeStart + selectedQuote.length;
      const last = runs.at(-1);
      if (last && last.tone === tones[index] && last.active === active) last.text += requestText[index];
      else runs.push({ text: requestText[index], tone: tones[index], active });
    }
    return runs;
  }, [points, requestText, selectedQuote, selectedSource]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 2600);
    return () => clearTimeout(timer);
  }, [copied]);

  // When the last open item is answered and every suggestion is ticked, move on to Share by itself.
  const wasReady = useRef(signoffReady);
  useEffect(() => {
    if (step === 2 && signoffReady && !wasReady.current) {
      const timer = setTimeout(() => {
        wasReady.current = true;
        setCopied("Everything is answered. Your agreed brief is ready.");
        setStep(3);
        setScrollTarget("agreed");
      }, 700);
      return () => clearTimeout(timer);
    }
    wasReady.current = signoffReady;
  }, [signoffReady, step]);

  function showQuote(point: BriefPoint) {
    setSelectedQuote(point.quotedSpan);
    setSelectedSource(point.source);
    if (point.source === "request") document.getElementById("message")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function renderItem(point: BriefPoint) {
    const clientLanguageName = languageName[clientLanguage === "hinglish" ? "hi" : clientLanguage];
    const defaults = point.category === "language"
      ? {
          options: clientLanguage === "en" ? ["English only", "English and Hindi"] : ["English only", `${clientLanguageName} only`, `English and ${clientLanguageName}`],
          followup: "Who will visit the site, and which language do they read most comfortably?",
          reason: "Each extra language means translating every page and its content.",
        }
      : defaultSuggestions[point.category];
    const open = point.label === "Unclear" || point.label === "Missing";
    return <article className={`item item-${point.label.toLowerCase()}`} key={point.id}>
      <div className="item-head">
        {point.label === "Assumed" && <input type="checkbox" className="verify-box" aria-label={`I have checked: ${point.editedValue}`} checked={point.verified} onChange={(event) => updatePoint(point.id, { verified: event.target.checked })} />}
        <div className="item-text">
          {open
            ? <h3>{titleFor(point)}</h3>
            : <>
              <span className="item-cat">{titleFor(point)}</span>
              <input className="item-value" aria-label={`Edit ${titleFor(point)}`} value={point.editedValue} onChange={(event) => updatePoint(point.id, { editedValue: event.target.value })} />
            </>}
        </div>
        <label className="sr-only" htmlFor={`label-${point.id}`}>Status of {titleFor(point)}</label>
        <select className="item-label" id={`label-${point.id}`} value={point.label} onChange={(event) => updatePoint(point.id, { label: event.target.value as PointLabel, source: event.target.value === "Assumed" ? "assumption" : point.source })}>
          <option>Confirmed</option><option>Unclear</option><option>Missing</option><option>Assumed</option>
        </select>
      </div>
      {point.quotedSpan && <button className="quote" onClick={() => showQuote(point)}>“{point.quotedSpan}” <span>{point.source === "client reply" ? "from their reply" : "show in request"}</span></button>}
      {point.quotedSpan && <EnglishLine text={point.quotedSpan} />}
      {!open && point.editedValue && translationKey(point.editedValue) !== translationKey(point.quotedSpan) && <EnglishLine text={point.editedValue} label="Value in English" />}
      {(open || point.label === "Assumed") && <p className="item-note">{forProduct(point.rationale || "Not mentioned in the request.", points)}</p>}
      {open && <div className="item-actions">
        <div className="chips">
          {point.label === "Unclear" && point.quotedSpan && <button className="chip chip-accept" onClick={() => updatePoint(point.id, { label: "Confirmed", editedValue: point.quotedSpan.replace(/[.!]+$/, ""), rationale: "Accepted as stated." })}><Check size={14} aria-hidden="true" /> Accept their wording</button>}
          {defaults?.options.map((option) => <button key={option} className="chip" onClick={() => acceptAssumption(point, option, defaults.reason)}>{option}</button>)}
          <button className="chip chip-quiet" onClick={() => setTypingPointId(typingPointId === point.id ? null : point.id)} aria-expanded={typingPointId === point.id}>Type my own</button>
          {defaults && <button className="chip chip-quiet" onClick={() => { setHelperPointId(helperPointId === point.id ? null : point.id); setHelperAnswer(""); }} aria-expanded={helperPointId === point.id}><HelpCircle size={14} aria-hidden="true" /> Not sure, help me</button>}
        </div>
        {typingPointId === point.id && <div className="inline-form">
          <input autoFocus aria-label={`Your answer for ${titleFor(point)}`} placeholder="Type the answer" value={answers[point.id] ?? ""} onChange={(event) => setAnswers((current) => ({ ...current, [point.id]: event.target.value }))} onKeyDown={(event) => { if (event.key === "Enter") answerOpenPoint(point); }} />
          <button className="button button-small" onClick={() => answerOpenPoint(point)} disabled={!(answers[point.id] ?? "").trim()}>Add</button>
        </div>}
        {defaults && helperPointId === point.id && <div className="inline-form helper">
          <label htmlFor={`helper-${point.id}`}>{defaults.followup}</label>
          <div className="inline-form-row">
            <input id={`helper-${point.id}`} value={helperAnswer} onChange={(event) => setHelperAnswer(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") applyGuidedAnswer(point, defaults); }} placeholder="A short answer is enough" />
            <button className="button button-small" onClick={() => applyGuidedAnswer(point, defaults)} disabled={!helperAnswer.trim()}>Suggest an option</button>
          </div>
        </div>}
      </div>}
    </article>;
  }

  /** One saved brief. `compact` (the Paste page) is just "click to continue"; versions and delete live in My briefs. */
  function renderBriefRow(brief: SavedBrief, compact = false) {
    const status = statusOf(brief);
    const label = status.ready ? "Ready to sign" : status.open ? `${status.open} open` : status.toTick ? `${status.toTick} to tick` : "Not reviewed";
    const versionCount = brief.versions.length || (brief.result ? 1 : 0);
    const confirming = confirmDeleteId === brief.id;
    return <li key={brief.id} className={`history-item${brief.id === currentId ? " is-current" : ""}${confirming ? " is-confirming" : ""}`}>
      <button className="history-open" onClick={() => openBrief(brief)}>
        <strong>{brief.title}</strong>
        <span>Updated {formatWhen(brief.updatedAt)}{brief.id === currentId ? ", open now" : ""}</span>
      </button>
      <span className={`tag${status.ready ? " tag-ready" : ""}`}>{label}</span>
      {compact ? null : confirming
        ? <span className="row-confirm" role="alert">
            <span>Delete this brief and its {versionCount === 1 ? "version" : `${versionCount} versions`}?</span>
            <button className="button button-ghost button-small" onClick={() => setConfirmDeleteId(null)}>Keep</button>
            <button className="button button-danger button-small" onClick={() => deleteBrief(brief.id)}>Delete</button>
          </span>
        : <span className="row-actions">
            {brief.result && <button className="button button-ghost button-small" onClick={() => openVersions(brief)} aria-label={`Versions of ${brief.title}`}><HistoryIcon size={14} aria-hidden="true" /> Versions ({versionCount})</button>}
            <button className="icon-button" onClick={() => setConfirmDeleteId(brief.id)} aria-label={`Delete brief: ${brief.title}`} title="Delete"><Trash2 size={16} aria-hidden="true" /></button>
          </span>}
    </li>;
  }

  const steps: [1 | 2 | 3, string][] = [[1, "Paste"], [2, "Review"], [3, "Share"]];
  const syncLabel = { guest: "", loading: "Loading your briefs…", saving: "Saving…", saved: "All changes saved to your account", offline: "Offline: changes will save when you're back", error: "Not saved yet, trying again" }[store.sync];

  if (waiting) {
    return <main className="shell welcome-wait" aria-busy="true"><p className="fine"><LoaderCircle className="spin" size={16} aria-hidden="true" /> Loading BriefReady…</p></main>;
  }

  if (showWelcome) {
    const signingUp = authMode === "signup";
    return (
      <main className="shell welcome">
        <span className="brand"><span className="brand-mark" aria-hidden="true">B</span>BriefReady</span>
        <div className="welcome-grid">
          <section className="welcome-body">
            <h1>Turn vague client requests into clear briefs.</h1>
            <p className="lede">See what the client actually said, what&apos;s vague and what&apos;s missing. Send the right questions, and keep the brief updated until they sign it off.</p>
            <aside className="preview" aria-label="Example of a reviewed request">
              <p className="preview-label">A client wrote:</p>
              <p className="preview-message">Need a <mark className="hl hl-stated">website for my bakery</mark> with <mark className="hl hl-stated">online ordering</mark>. Something <mark className="hl hl-vague">modern</mark>, and <mark className="hl hl-vague">quickly</mark> please.</p>
              <ul className="preview-items">
                <li><span>Online ordering</span><span className="tag tag-ready">Confirmed</span></li>
                <li><span>Deadline: &ldquo;quickly&rdquo;</span><span className="tag tag-vague">Unclear</span></li>
                <li><span>Number of pages</span><span className="tag">Missing</span></li>
              </ul>
            </aside>
          </section>

          {choosingAccount ? <section className="auth-card" aria-labelledby="auth-title">
            <h2 id="auth-title">Choose an account</h2>
            <p className="fine">Accounts used on this device.</p>
            <ul className="account-choices">
              {knownAccounts.map((account) => <li key={account.email}>
                <button className="account-choice" onClick={() => void chooseAccount(account)}>
                  <span className="avatar" aria-hidden="true">{account.name.trim().charAt(0).toUpperCase() || "A"}</span>
                  <span className="account-choice-text"><strong>{account.name}</strong><span>{account.email}</span></span>
                  <span className="account-choice-via">{isSignedIn(account) ? "Signed in" : account.provider === "google" ? "Google" : "Password"}</span>
                </button>
                <button className="icon-button" onClick={() => forgetKnown(account.email)} aria-label={`Remove ${account.email} from this device`} title="Remove from this device"><X size={15} aria-hidden="true" /></button>
              </li>)}
            </ul>
            {store.authError && <p className="warning" role="alert">{store.authError}</p>}
            <button className="button button-ghost auth-guest" onClick={() => { setChoosingAccount(false); setAuthEmail(""); setAuthPassword(""); }}>Use another account</button>
            {addingAccount && store.user
              ? <button className="button button-ghost auth-guest" onClick={() => setAddingAccount(false)}>Back to {store.user.name}</button>
              : <button className="button button-ghost auth-guest" onClick={continueAsGuest}>Continue as a guest</button>}
          </section> : <section className="auth-card" aria-labelledby="auth-title">
            <h2 id="auth-title">{signingUp ? "Create your account" : addingAccount ? "Add another account" : "Sign in to BriefReady"}</h2>
            <p className="fine">{signingUp ? "Your briefs are saved privately, on any device." : "Pick up your briefs on any device."}</p>

            <form className="auth-form" onSubmit={(event) => void submitAuth(event)} noValidate>
              {signingUp && <label className="field">
                <span>Your name</span>
                <input value={authName} onChange={(event) => setAuthName(event.target.value)} autoComplete="name" />
              </label>}
              <label className="field">
                <span>Email</span>
                <input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} autoComplete="email" inputMode="email" />
              </label>
              <label className="field">
                <span>Password{signingUp && <em> (at least 8 characters)</em>}</span>
                <span className="password">
                  <input ref={passwordInput} type={showPassword ? "text" : "password"} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} autoComplete={signingUp ? "new-password" : "current-password"} />
                  <button type="button" className="icon-button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button>
                </span>
              </label>
              {authMessage && <p className={/Almost done|confirm/.test(authMessage) ? "notice" : "warning"} role="alert">{authMessage}</p>}
              {store.authError && <p className="warning" role="alert">{store.authError}</p>}
              <button className="button button-primary auth-submit" type="submit" disabled={!canSubmitAuth}>
                {authBusy ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : null}
                {signingUp ? "Create account" : "Sign in"}
              </button>
            </form>

            <p className="auth-switch">{signingUp ? "Already have an account?" : "New to BriefReady?"} <button className="link" onClick={() => { setAuthMode(signingUp ? "signin" : "signup"); setAuthMessage(""); }}>{signingUp ? "Sign in" : "Create an account"}</button></p>

            <div className="auth-or" aria-hidden="true"><span>or</span></div>

            <button className="google-button" onClick={() => void store.signIn()}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
              Continue with Google
            </button>
            {addingAccount && store.user
              ? <button className="button button-ghost auth-guest" onClick={() => setAddingAccount(false)}>Back to {store.user.name}</button>
              : <button className="button button-ghost auth-guest" onClick={continueAsGuest}>Continue as a guest</button>}
            <p className="fine welcome-fine"><ShieldCheck size={15} aria-hidden="true" /> <span>As a guest, briefs stay in this browser only. You can sign in later and move them into your account. <a href="/privacy">Privacy</a></span></p>
          </section>}
        </div>
        <div className={`toast no-print${copied ? " show" : ""}`} role="status" aria-live="polite">{copied}</div>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="bar no-print">
        <button className="brand brand-button" onClick={() => clearDraft()} title="Start a new brief" aria-label="BriefReady: start a new brief"><span className="brand-mark" aria-hidden="true">B</span>BriefReady</button>
        <ol className="progress" aria-label="Steps">
          {steps.map(([number, name]) => <li key={number} className={step === number ? "current" : step > number ? "done" : ""} aria-current={step === number ? "step" : undefined}>
            <button onClick={() => { setView("steps"); setStep(number); }} disabled={number > 1 && !result}><span className="dot">{step > number ? <Check size={12} aria-hidden="true" /> : number}</span>{name}</button>
          </li>)}
        </ol>
        <div className="bar-end">
          {!store.enabled && <button className={`button button-ghost button-small${view === "history" ? " is-on" : ""}`} onClick={() => openMyBriefs(view !== "history")} aria-pressed={view === "history"}><FileText size={14} aria-hidden="true" /> My briefs{history.length ? ` (${history.length})` : ""}</button>}
          {store.enabled && (store.user
            ? <details className="account" ref={accountMenu}>
                <summary className="account-chip" aria-label={`Account: ${store.user.name}. ${syncLabel}`}>
                  <span className="avatar" aria-hidden="true">{store.user.name.trim().charAt(0).toUpperCase() || "A"}</span>
                  <span className="account-first">{store.user.name.split(" ")[0]}</span>
                  <span className={`sync-dot sync-${store.sync}`} aria-hidden="true" />
                </summary>
                <div className="account-menu">
                  <strong>{store.user.name}</strong>
                  {store.user.email && <span className="account-email">{store.user.email}</span>}
                  <span className={`sync sync-${store.sync}`} role="status">{syncLabel}</span>
                  <hr />
                  <button className="menu-item" onClick={() => { accountMenu.current?.removeAttribute("open"); openMyBriefs(true); }}><FileText size={15} aria-hidden="true" /> My briefs{history.length ? <span className="menu-count">{history.length}</span> : null}</button>
                  <hr />
                  <span className="menu-label">Switch account</span>
                  <span className="menu-account is-current" aria-current="true"><span className="avatar" aria-hidden="true">{store.user.name.trim().charAt(0).toUpperCase() || "A"}</span><span className="menu-account-text"><strong>{store.user.name}</strong><span>{store.user.email}</span></span><Check size={15} aria-label="Current account" /></span>
                  {knownAccounts.filter((account) => account.id !== store.user?.id).map((account) => <span key={account.email} className="menu-account-row">
                    <button className="menu-account" onClick={() => void chooseAccount(account)}>
                      <span className="avatar" aria-hidden="true">{account.name.trim().charAt(0).toUpperCase() || "A"}</span>
                      <span className="menu-account-text"><strong>{account.name}</strong><span>{isSignedIn(account) ? account.email : "Signed out"}</span></span>
                    </button>
                    {!isSignedIn(account) && <button className="icon-button" onClick={() => forgetKnown(account.email)} aria-label={`Remove ${account.name} from this device`} title="Remove from this device"><X size={15} aria-hidden="true" /></button>}
                  </span>)}
                  <button className="menu-item" onClick={() => void addAccount()}><UserRound size={15} aria-hidden="true" /> Add another account</button>
                  <hr />
                  <button className="menu-item" onClick={() => { accountMenu.current?.removeAttribute("open"); void signOut(); }}><LogOut size={15} aria-hidden="true" /> Sign out of {store.user.name.split(" ")[0]}</button>
                </div>
              </details>
            : <details className="account" ref={accountMenu}>
                <summary className="account-chip" aria-label="Guest: briefs saved in this browser">
                  <span className="avatar avatar-guest" aria-hidden="true"><UserRound size={16} /></span>
                  <span className="account-first">Guest</span>
                </summary>
                <div className="account-menu">
                  <strong>Guest</strong>
                  <span className="account-email">Your briefs are saved in this browser only.</span>
                  <hr />
                  <button className="menu-item" onClick={() => { accountMenu.current?.removeAttribute("open"); openMyBriefs(true); }}><FileText size={15} aria-hidden="true" /> My briefs{history.length ? <span className="menu-count">{history.length}</span> : null}</button>
                  <button className="menu-item" onClick={() => { accountMenu.current?.removeAttribute("open"); openSignIn(true); }} disabled={!store.ready}><LogIn size={15} aria-hidden="true" /> Sign in</button>
                </div>
              </details>)}
        </div>
      </header>

      <div className="banners no-print">
        {store.authError && <p className="warning" role="alert">{store.authError} <button className="link" onClick={store.clearAuthError}>Dismiss</button></p>}
        {store.user && store.syncMessage && <p className="warning" role="status">{store.syncMessage}</p>}
        {confirmSignOut && <div className="warning banner-row" role="alert">
          <span>Some changes haven&apos;t reached your account yet. If you sign out now they stay in this browser and save next time you sign in.</span>
          <span className="banner-actions"><button className="button button-ghost button-small" onClick={() => signOut()}>Try again</button><button className="button button-small" onClick={() => signOut(true)}>Sign out anyway</button></span>
        </div>}
        {store.user && store.toMove.length > 0 && !store.moveDismissed && view === "steps" && <div className="notice banner-row">
          <span>You have {store.toMove.length} {store.toMove.length === 1 ? "brief" : "briefs"} saved in this browser. Move {store.toMove.length === 1 ? "it" : "them"} into your account to open {store.toMove.length === 1 ? "it" : "them"} on any device?</span>
          <span className="banner-actions"><button className="button button-ghost button-small" onClick={store.dismissMove}>Not now</button><button className="button button-small" onClick={() => void moveBriefs()} disabled={store.moving}>{store.moving ? "Moving…" : "Move into my account"}</button></span>
        </div>}
      </div>

      {view === "steps" && step === 1 && <section className="screen no-print">
        <h1>What did the client ask for?</h1>
        <p className="lede">Paste their message as it is. BriefReady separates what they actually said from what still needs an answer.</p>
        <div className="paper">
          <label className="sr-only" htmlFor="request">The client&apos;s message</label>
          <textarea id="request" maxLength={12000} value={requestText} onChange={(event) => { setRequestText(event.target.value); setError(""); }} placeholder="e.g. Hi! Can you build a modern website for my bakery? We need online ordering…" />
          <div className="paper-foot">
            <button className="link" onClick={() => setRequestText(sampleRequest)}>Try an example</button>
            <span>{requestText.length.toLocaleString()} / 12,000</span>
          </div>
        </div>
        {pii.length > 0 && <p className="warning" role="alert"><AlertTriangle size={16} aria-hidden="true" /> This message may contain a {pii.join(" and ")}. Remove it before reviewing.</p>}
        {error && <p className="warning" role="alert">{error}</p>}
        <div className="step-nav">
          <p className="fine"><ShieldCheck size={15} aria-hidden="true" /> Leave out names, phone numbers and emails. {store.user ? "Your briefs are saved in your private account, visible only to you." : `Your briefs are saved only in this browser, visible to you alone.${store.enabled ? " Sign in to keep them in a private account you can open on any device." : ""}`}</p>
          <button className="button button-primary" onClick={analyze} disabled={loading || !requestText.trim()}>
            {loading ? <><LoaderCircle className="spin" size={17} aria-hidden="true" /> Reviewing</> : "Review request"}
          </button>
        </div>
        {history.length > 0 && <section className="recent">
          <div className="recent-head"><h2>Recent briefs</h2><button className="link" onClick={() => openMyBriefs(true)}>See all {history.length}</button></div>
          <ul className="history-list">{history.slice(0, 3).map((brief) => renderBriefRow(brief, true))}</ul>
        </section>}
      </section>}

      {view === "steps" && step === 2 && result && <section className="screen no-print">
        <h1>Here&apos;s what the request says</h1>
        <p className="lede">Mint is stated clearly. Yellow is too vague to build from. Anything not mentioned is listed as missing.</p>
        <div className="paper message" id="message" aria-label="The client's message with highlights">
          {segments.map((segment, index) => segment.tone
            ? <mark key={index} className={`hl hl-${segment.tone}${segment.active ? " hl-active" : ""}`}>{segment.text}</mark>
            : <span key={index} className={segment.active ? "hl-active" : undefined}>{segment.text}</span>)}
        </div>
        <ul className="tally" aria-label="Summary">
          <li><span className="swatch swatch-stated" />{confirmedPoints.length} stated</li>
          <li><span className="swatch swatch-vague" />{points.filter((point) => point.label === "Unclear").length} vague</li>
          <li><span className="swatch swatch-missing" />{points.filter((point) => point.label === "Missing").length} missing</li>
          {assumptions.length > 0 && <li><span className="swatch swatch-assumed" />{assumptions.length} suggested</li>}
        </ul>
        {notice && <p className="notice">{notice}</p>}
        <p className="language-line">
          <label htmlFor="client-language">Client&apos;s language</label>
          <select id="client-language" value={clientLanguage} onChange={(event) => {
            const value = event.target.value;
            if (isClientLanguage(value)) { setResult((current) => current ? { ...current, language: value } : current); setMessageChoice(null); }
          }}>
            {clientLanguages.map((code) => <option key={code} value={code}>{languageName[code]}</option>)}
          </select>
          {clientLanguage !== "en" && <label className="switch"><input type="checkbox" checked={showEnglish} onChange={(event) => setShowEnglish(event.target.checked)} /> Show English translations</label>}
        </p>
        {clientLanguage !== "en" && showEnglish && <div className="paper translation" aria-label="The client's message in English">
          <span className="translation-label">The client&apos;s message in English (AI translation)</span>
          <p>{(requestText.match(/[^.!?।\n]+[.!?।]*/g) ?? []).map((sentence) => englishFor(sentence.trim()) ?? null).some((item) => item === null)
            ? (translating ? "Translating…" : <>Translation isn&apos;t available right now. <button className="link" onClick={retryTranslation}>Try again</button></>)
            : (requestText.match(/[^.!?।\n]+[.!?।]*/g) ?? []).map((sentence) => englishFor(sentence.trim()) ?? "").map((text) => /[.!?]$/.test(text) ? text : `${text}.`).join(" ")}</p>
        </div>}

        {openPoints.length > 0 && <section className="block">
          <h2>Needs an answer <span className="count">{openPoints.length}</span></h2>
          <p className="block-lede">Pick a suggestion, type the answer, or leave it for the client.</p>
          {openPoints.map(renderItem)}
        </section>}
        {assumptions.length > 0 && <section className="block">
          <h2>Your suggestions <span className="count">{assumptions.length}</span></h2>
          <p className="block-lede">Tick each one once you have checked it. They stay marked as assumed, never as stated.</p>
          {assumptions.map(renderItem)}
        </section>}
        {confirmedPoints.length > 0 && <section className="block">
          <h2>Stated in the request <span className="count">{confirmedPoints.length}</span></h2>
          <p className="block-lede">Edit the wording if you need to. The quote stays as proof.</p>
          {confirmedPoints.map(renderItem)}
        </section>}

        <div className="step-nav">
          <button className="button button-ghost" onClick={() => setStep(1)}>Edit request</button>
          <p className="fine">{unresolvedCount ? `${unresolvedCount} still open. You can ask the client about them next.` : "Everything has an answer."}</p>
          <button className="button button-primary" onClick={() => setStep(3)}>Continue to share</button>
        </div>
      </section>}

      {view === "steps" && step === 3 && result && <section className="screen">
        <div className="no-print">
          <h1>Send this to the client</h1>
          <p className="lede">Ask the open questions, share the draft brief, then paste their reply to update it.</p>
        </div>

        <section className="card no-print">
          <div className="card-head"><h2>Questions to send</h2><span className="count">{questions.length}</span></div>
          {questions.length ? <ol className="questions">
            {questions.map((question) => <li key={question.id}><strong>{forProduct(question.prompt, points)}</strong><span>{forProduct(question.whyWeAsk, points)}</span></li>)}
          </ol> : <p className="all-clear"><CheckCircle2 size={17} aria-hidden="true" /> No open questions. Everything has an answer.</p>}
          {clientLanguage !== "en" && questions.length > 0 && <div className="message-language">
            <span id="message-language-label">Send the questions in</span>
            <div className="segmented" role="group" aria-labelledby="message-language-label">
              {[clientLanguage, "en" as const].map((code) => <button key={code} className={messageLanguage === code ? "is-on" : ""} aria-pressed={messageLanguage === code} onClick={() => setMessageChoice(code)}>{languageName[code]}</button>)}
            </div>
            {messageLanguage !== "en" && <details className="message-preview">
              <summary>Preview the message in {languageName[messageLanguage]}</summary>
              <pre lang={messageLanguage === "hinglish" ? "hi-Latn" : messageLanguage}>{questionsMessage(points, questions, "whatsapp", messageLanguage)}</pre>
            </details>}
          </div>}
          <div className="card-actions">
            <button className="button button-primary" onClick={() => copyQuestions("whatsapp")} disabled={!questions.length}><MessageCircle size={16} aria-hidden="true" /> Copy for WhatsApp</button>
            <button className="button button-ghost" onClick={() => copyQuestions("email")} disabled={!questions.length}><Copy size={16} aria-hidden="true" /> Copy for email</button>
          </div>
        </section>

        <section className="card no-print">
          <div className="card-head"><h2>Draft brief</h2><span className="tag">Draft</span></div>
          <div className="brief">
            {decisionChecklist.filter((item) => hasDecision(points, item.category)).map((item) => {
              const resolved = resolvedFor(item.category);
              const open = points.find((candidate) => candidate.category === item.category && (candidate.label === "Missing" || candidate.label === "Unclear"));
              // One input per resolved point; the first keeps the same key in both cases so typing keeps focus.
              return <div className="brief-row" key={item.category}>
                <label htmlFor={`brief-${item.category}`}>{forProduct(item.title, points)}</label>
                <div className="brief-values">
                  {(resolved.length ? resolved : [null]).map((point, index) => <input
                    key={`field-${item.category}-${index}`}
                    id={index === 0 ? `brief-${item.category}` : undefined}
                    aria-label={`Edit ${item.title}`}
                    value={point ? point.editedValue : ""}
                    placeholder="To be confirmed"
                    onChange={(event) => point
                      ? updatePoint(point.id, { editedValue: event.target.value })
                      : open && event.target.value && acceptAssumption(open, event.target.value, "Entered by the user.")}
                  />)}
                  {resolved.map((point) => <EnglishLine key={`en-${point.id}`} text={point.editedValue} />)}
                </div>
              </div>;
            })}
          </div>
          <h3 className="subhead">Deliverables checklist</h3>
          {deliverablePoints.length ? <ul className="checklist">
            {deliverablePoints.map((point) => <li key={`check-${point.id}`}><label><input type="checkbox" checked={point.verified} onChange={(event) => updatePoint(point.id, { verified: event.target.checked })} /> {capitalise(pointValue(point))}</label></li>)}
          </ul> : <p className="muted">No deliverables are stated yet.</p>}
          <div className="card-actions"><button className="button button-ghost" onClick={copyDraftBrief}><Copy size={16} aria-hidden="true" /> Copy draft brief</button></div>
        </section>

        <section className="card no-print">
          <div className="card-head"><h2>Paste their reply</h2></div>
          <p className="card-lede">Only sentences that answer an open item are used, and each one is quoted.</p>
          <label className="sr-only" htmlFor="client-reply">The client&apos;s reply</label>
          <textarea className="reply" id="client-reply" value={replyText} onChange={(event) => setReplyText(event.target.value)} placeholder="e.g. Six pages is fine. We'll send the photos. We need it by 20 January." />
          {replyNotice && <p className="notice">{replyNotice} {replyNotice.startsWith("Updated") && <button className="link" onClick={() => setStep(2)}>See the changes</button>}</p>}
          <div className="card-actions"><button className="button button-primary" onClick={mergeReply} disabled={!replyText.trim()}>Update brief</button></div>
        </section>

        <section id="agreed" className={`card signoff ${signoffReady ? "is-ready" : "is-locked"}`}>
          <div className="card-head no-print"><h2>Agreed brief</h2><span className={`tag ${signoffReady ? "tag-ready" : ""}`}>{signoffReady ? "Ready to sign" : "Locked"}</span></div>
          {!signoffReady ? <p className="card-lede no-print">This unlocks when nothing is vague or missing and every suggestion is ticked. Right now: {unresolvedCount} open, {assumptions.filter((point) => !point.verified).length} to tick.</p> : <>
            <p className="card-lede no-print">A dated brief with each stated point&apos;s quote and an approval line for the client.</p>
            {clientLanguage !== "en" && <div className="message-language no-print">
              <span id="brief-language-label">Download in</span>
              <div className="segmented" role="group" aria-labelledby="brief-language-label">
                {[clientLanguage, "en" as const].map((code) => <button key={code} className={briefLanguage === code ? "is-on" : ""} aria-pressed={briefLanguage === code} onClick={() => setBriefChoice(code)}>{languageName[code]}</button>)}
              </div>
              {briefLanguage === "en" && translating && <p className="fine">Translating the brief into English…</p>}
              {briefLanguage === "en" && englishIncomplete && !translating && <div className="warning banner-row" role="status">
                <span>{translationNote || "Some of the client's answers aren't translated yet."} The English brief is only available fully in English, so it is held back until everything is translated. The {languageName[clientLanguage]} version works now.</span>
                <span className="banner-actions"><button className="button button-small" onClick={retryTranslation}>Try again</button></span>
              </div>}
              {briefLanguage === "en" && !englishIncomplete && translationNote && <p className="warning" role="status">{translationNote}</p>}
            </div>}
            {(() => {
              const local = briefLanguage !== "en" ? wording[briefLanguage] : null;
              const doc = local?.doc;
              const titleIn = (category: PointCategory) => forProduct(local?.titles[category] ?? titleOf(category), points);
              return <div className="signoff-document print-only" lang={briefLanguage === "hinglish" ? "hi-Latn" : briefLanguage}>
                <div className="document-brand">BriefReady <span>{doc?.title ?? "Project brief"}</span></div>
                <h3>{doc?.title ?? "Project brief"}</h3>
                <p className="document-date">{doc ? `${doc.date}: ${formatDateIn(briefLanguage)}` : `Version date: ${formatDate()}`}</p>
                {briefSections.map((section) => <section key={section.title} className="document-section">
                  <h4>{doc?.sections[section.title as keyof typeof doc.sections] ?? section.title}</h4>
                  <dl>{section.categories.filter((category) => hasDecision(points, category)).map((category) => {
                    const entries = entriesFor(points, category, true, briefView);
                    // In English, show the client's words only where they add something beyond the value itself.
                    const quotes = local || clientLanguage !== "en" ? [] : points.filter((point) => point.category === category && point.label === "Confirmed" && point.quotedSpan && point.quotedSpan.toLowerCase().replace(/[.\s]+$/, "") !== (point.editedValue || "").toLowerCase().replace(/[.\s]+$/, ""));
                    return <div key={category}><dt>{titleIn(category)}</dt><dd>
                      {entries.length ? entries.map((entry) => entry.text).join(", ") : doc?.toBeConfirmed ?? "To be confirmed"}
                      {quotes.map((point) => <small key={`q-${point.id}`}>From the {point.source === "client reply" ? "client's reply" : "request"}: “{point.quotedSpan}”</small>)}
                    </dd></div>;
                  })}</dl>
                </section>)}
                {assumptions.length > 0 && <section className="document-section"><h4>{doc?.assumptions ?? "Agreed assumptions"}</h4><dl>{assumptions.map((point) => <div key={`sign-${point.id}`}><dt>{titleIn(point.category)}</dt><dd>{valueIn(point, briefView).text}</dd></div>)}</dl></section>}
                {deliverablePoints.length > 0 && <section className="document-section"><h4>{doc?.checklist ?? "Deliverables checklist"}</h4>{deliverablePoints.map((point) => <p key={`deliverable-${point.id}`} className="document-check">☐ {valueIn(point, briefView).text}</p>)}</section>}
                <div className="approval-line"><span>{doc?.clientName ?? "Client name"}</span><span>{doc?.signature ?? "Signature"}</span><span>{doc?.date ?? "Date"}</span></div>
              </div>;
            })()}
            <div className="card-actions no-print">
              <button className="button button-primary" onClick={() => window.print()} disabled={englishIncomplete || translating}><ArrowDownToLine size={16} aria-hidden="true" /> Save as PDF</button>
              <button className="button button-ghost" onClick={() => exportBrief("whatsapp")} disabled={englishIncomplete || translating}><MessageCircle size={16} aria-hidden="true" /> Copy for WhatsApp</button>
              <button className="button button-ghost" onClick={() => exportBrief("email")} disabled={englishIncomplete || translating}><Copy size={16} aria-hidden="true" /> Copy for email</button>
              <button className="button button-ghost" onClick={() => exportBrief("markdown")} disabled={englishIncomplete || translating}><FileText size={16} aria-hidden="true" /> Download Markdown</button>
            </div>
          </>}
        </section>

        <div className="step-nav no-print">
          <button className="button button-ghost" onClick={() => setStep(2)}>Back to review</button>
        </div>
      </section>}

      {view === "versions" && result && (() => {
        const latest = versions.at(-1)?.number ?? 0;
        const pick = (wanted: number | null, fallback: number) => versions.find((item) => item.number === wanted) ?? versions.find((item) => item.number === fallback) ?? versions[0];
        const first = pick(compareA, versions.at(-2)?.number ?? versions[0]?.number ?? 0);
        const second = pick(compareB, latest);
        const rows = first && second ? compareRows(first.points, second.points) : [];
        const changedCount = rows.filter((row) => row.changed).length;
        return <section className="screen no-print">
          <h1>Version history</h1>
          <p className="lede">Every review, client reply and burst of edits is saved as a version. Compare any two, or go back to an earlier one. Going back adds a new version, so nothing is ever lost.</p>

          {versions.length >= 2 && first && second && <section className="card compare" id="compare" aria-labelledby="compare-title">
            <h2 id="compare-title">Compare two versions</h2>
            <div className="compare-pick">
              <label>From <select value={first.number} onChange={(event) => setCompareA(Number(event.target.value))}>{versions.map((item) => <option key={item.id} value={item.number}>Version {item.number}: {causeLabel[item.cause]}</option>)}</select></label>
              <label>To <select value={second.number} onChange={(event) => setCompareB(Number(event.target.value))}>{versions.map((item) => <option key={item.id} value={item.number}>Version {item.number}: {causeLabel[item.cause]}{item.number === latest ? " (current)" : ""}</option>)}</select></label>
            </div>
            <p className="fine">{first.number === second.number ? "Pick two different versions to see what changed." : changedCount ? `${changedCount} of ${rows.length} decisions changed. Changed rows are marked.` : "These two versions are the same."}</p>
            <div className="compare-table-wrap">
              <table className="compare-table">
                <thead><tr><th scope="col">Decision</th><th scope="col">Version {first.number}</th><th scope="col">Version {second.number}</th></tr></thead>
                <tbody>{rows.map((row) => <tr key={row.category} className={row.changed ? "is-changed" : undefined}>
                  <th scope="row">{forProduct(row.title, points)}{row.changed && <span className="sr-only"> (changed)</span>}</th>
                  <td>{row.before}</td>
                  <td>{row.after}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>}

          <ol className="versions">
            {[...versions].reverse().map((item) => <li key={item.id} className={`version${item.number === latest ? " is-current" : ""}`}>
              <div className="version-head">
                <strong>Version {item.number}</strong>
                <span className="tag">{causeLabel[item.cause]}</span>
                {item.number === latest && <span className="tag tag-ready">Current</span>}
                <span className="version-when">{formatWhen(item.at)}</span>
              </div>
              {item.cause === "reply" && item.note && <blockquote className="version-note">{item.note.length > 280 ? `${item.note.slice(0, 280)}…` : item.note}</blockquote>}
              {item.cause === "restore" && item.note && <p className="fine">Went back to {item.note}.</p>}
              <ul className="version-changes">
                {item.changes.slice(0, 6).map((line) => <li key={line}>{forProduct(line, points)}</li>)}
                {item.changes.length > 6 && <li>and {item.changes.length - 6} more</li>}
              </ul>
              <div className="version-actions">
                {item.number !== latest && <button className="link" onClick={() => { setCompareA(item.number); setCompareB(latest); setScrollTarget("compare"); }}>Compare with current</button>}
                {item.number !== latest && (confirmRestore === item.number
                  ? <span className="confirm-row" role="alert">Go back to version {item.number}? The current brief stays in the history.
                      <button className="button button-small" onClick={() => restoreVersion(item)}>Restore</button>
                      <button className="button button-ghost button-small" onClick={() => setConfirmRestore(null)}>Cancel</button>
                    </span>
                  : <button className="button button-ghost button-small" onClick={() => setConfirmRestore(item.number)}><RotateCcw size={14} aria-hidden="true" /> Restore this version</button>)}
              </div>
            </li>)}
          </ol>
          <div className="step-nav"><button className="button button-ghost" onClick={() => openMyBriefs(true)}>Back to My briefs</button><button className="button button-ghost" onClick={() => setView("steps")}>Open the brief</button></div>
        </section>;
      })()}

      {view === "history" && <section className="screen no-print">
        <h1>My briefs</h1>
        <p className="lede">{store.user
          ? `Every request you review is saved here automatically, in your private account (${store.user.email || store.user.name}). Only you can see them, on any device where you sign in.`
          : "Every request you review is saved here automatically. They are stored only in this browser on this device, so nobody else can see them, not even us."}</p>
        {store.user && store.toMove.length > 0 && <div className="notice banner-row">
          <span>{store.toMove.length} {store.toMove.length === 1 ? "brief is" : "briefs are"} still only in this browser.</span>
          <span className="banner-actions"><button className="button button-small" onClick={() => void moveBriefs()} disabled={store.moving}>{store.moving ? "Moving…" : "Move into my account"}</button></span>
        </div>}
        {!store.ready ? <p className="fine"><LoaderCircle className="spin" size={15} aria-hidden="true" /> Loading your briefs…</p> : history.length ? <>
          <ul className="history-list">{history.map((brief) => renderBriefRow(brief))}</ul>
          <div className="step-nav">
            {confirmDeleteAll
              ? <><p className="fine">Delete all {history.length} briefs from {store.user ? "your account" : "this browser"}? This cannot be undone.</p><button className="button button-ghost" onClick={() => setConfirmDeleteAll(false)}>Keep them</button><button className="button button-danger" onClick={deleteAllBriefs}>Delete all</button></>
              : <><button className="button button-ghost" onClick={() => setView("steps")}>Back</button><button className="button button-ghost" onClick={() => setConfirmDeleteAll(true)}>Delete all briefs</button></>}
          </div>
        </> : <div className="empty">
          <p>No briefs yet. Paste a client&apos;s request to start your first one.</p>
          <button className="button button-primary" onClick={() => clearDraft()}>Start a brief</button>
        </div>}
      </section>}

      <footer className="foot no-print">No quote, no claim. Every stated point keeps the client&apos;s own words. <a href="/privacy">Privacy</a></footer>
      <div className={`toast no-print${copied ? " show" : ""}`} role="status" aria-live="polite">{copied}</div>
    </main>
  );
}
