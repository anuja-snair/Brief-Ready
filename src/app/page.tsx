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
  LoaderCircle,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { buildQuestions, decisionChecklist, detectPii, rulesOnlyAnalysis } from "@/lib/rules";
import { mergeClientReply } from "@/lib/reply-merge";
import type { AnalysisResult, BriefPoint, PointLabel } from "@/lib/types";

const sampleRequest = "Build a modern website quickly for my bakery. Need online ordering and a gallery. Budget 20k.";
const storageKey = "briefready-draft-v1";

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

function safeDraft(raw: string | null): { requestText: string; result: AnalysisResult | null } {
  if (!raw) return { requestText: "", result: null };
  try {
    const parsed = JSON.parse(raw);
    return {
      requestText: typeof parsed.requestText === "string" ? parsed.requestText : "",
      result: parsed.result && Array.isArray(parsed.result.points) ? parsed.result : null,
    };
  } catch {
    return { requestText: "", result: null };
  }
}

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
  const [helperPointId, setHelperPointId] = useState<string | null>(null);
  const [helperAnswer, setHelperAnswer] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    const draft = safeDraft(window.localStorage.getItem(storageKey));
    setRequestText(draft.requestText);
    setResult(draft.result);
  }, []);

  useEffect(() => {
    if (!requestText && !result) return;
    window.localStorage.setItem(storageKey, JSON.stringify({ requestText, result }));
  }, [requestText, result]);

  const points = result?.points ?? [];
  const questions = useMemo(() => buildQuestions(points), [points]);
  const assumptions = points.filter((point) => point.label === "Assumed");
  const unresolvedCount = points.filter((point) => point.label === "Missing" || point.label === "Unclear").length;
  const allAssumptionsVerified = assumptions.every((point) => point.verified);
  const signoffReady = Boolean(result) && unresolvedCount === 0 && allAssumptionsVerified;
  const pii = detectPii(requestText);
  const resolvedFor = (category: string) => points.filter((point) => point.category === category && (point.label === "Confirmed" || point.label === "Assumed"));
  const valueFor = (category: string) => resolvedFor(category).map((point) => point.editedValue || point.point).join("; ") || "To be confirmed";
  const sourceText = selectedSource === "client reply" ? replyText : requestText;
  const selectedIndex = selectedQuote ? sourceText.indexOf(selectedQuote) : -1;

  async function analyze() {
    if (!requestText.trim()) {
      setError("Paste a project request to begin.");
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: requestText }),
      });
      if (!response.ok) throw new Error("Analysis service is unavailable. Showing a rules-only review instead.");
      const next = await response.json() as AnalysisResult;
      setResult(next);
      setNotice(next.usedFallback ? `Rules-only review · ${next.fallbackReason ?? "Groq was unavailable"}.` : "Analysis complete · every Confirmed point passed the quote check.");
    } catch (reason) {
      const fallback = rulesOnlyAnalysis(requestText);
      setResult(fallback);
      setNotice("Rules-only review · the analysis service could not be reached.");
      setError(reason instanceof Error ? reason.message : "Analysis could not be completed.");
    } finally {
      setLoading(false);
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
          const sourceText = next.source === "client reply" ? replyText : requestText;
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
    setResult((current) => current ? {
      ...current,
      points: mergeClientReply(current.points, replyText),
      usedFallback: current.usedFallback,
    } : current);
    setNotice("Reply checked · only points with a quote from the reply were updated.");
  }

  function briefText(format: "markdown" | "email" | "whatsapp") {
    const heading = format === "markdown" ? "# Agreed project brief" : "Agreed project brief";
    const body = decisionChecklist.map((item) => {
      const value = valueFor(item.category);
      const prefix = format === "markdown" ? `- **${item.title}:** ` : `${item.title}: `;
      const quotes = resolvedFor(item.category).filter((point) => point.label === "Confirmed" && point.quotedSpan).map((point) => `“${point.quotedSpan}”`);
      const citation = quotes.length ? ` (source: ${quotes.join(", ")})` : "";
      return `${prefix}${value}${citation}`;
    });
    const assumptionLines = assumptions.map((point) => `- ${point.editedValue} — Assumed, needs verification${point.verified ? " (verified by user)" : ""}`);
    return [heading, "", ...body, "", "Assumptions", ...(assumptionLines.length ? assumptionLines : ["- None"]), "", `Version date: ${new Date().toLocaleDateString()}`, "Client approval: ____________________", "Date: ____________________"].join("\n");
  }

  async function copyQuestions(format: "email" | "whatsapp") {
    const topQuestions = questions.slice(0, 7);
    const text = format === "email"
      ? `Hi,\n\nTo make sure I scope this correctly, could you clarify the following?\n\n${topQuestions.map((question, index) => `${index + 1}. ${question.prompt}\n   Why it matters: ${question.whyWeAsk}`).join("\n\n")}\n\nThanks!`
      : `Hi! A few quick questions so I can scope this accurately:\n${topQuestions.map((question, index) => `${index + 1}. ${question.prompt} (${question.whyWeAsk})`).join("\n")}`;
    await copyText(text);
    setCopied(format === "email" ? "Email questions copied" : "WhatsApp questions copied");
  }

  async function exportBrief(format: "markdown" | "email" | "whatsapp") {
    if (!signoffReady) return;
    const text = briefText(format);
    if (format === "markdown") {
      const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "briefready-agreed-brief.md";
      anchor.click();
      URL.revokeObjectURL(url);
      setCopied("Markdown brief downloaded");
      return;
    }
    await copyText(text);
    setCopied(`${format === "email" ? "Email" : "WhatsApp"} brief copied`);
  }

  function clearDraft() {
    window.localStorage.removeItem(storageKey);
    setRequestText("");
    setResult(null);
    setNotice("");
    setError("");
    setReplyText("");
    setSelectedQuote("");
    setSelectedSource("request");
  }

  return (
    <main className="app-shell">
      <header className="topbar no-print">
        <a className="wordmark" href="#top" aria-label="BriefReady home"><span className="mark">B</span> BriefReady</a>
        <div className="topbar-right">
          <span className="privacy-tag"><ShieldCheck size={15} aria-hidden="true" /> Private by design</span>
          <button className="quiet-button" onClick={clearDraft} title="Clear this draft"><RotateCcw size={15} /> Clear</button>
        </div>
      </header>

      <section className="intro" id="top">
        <div className="eyebrow"><span className="eyebrow-dot" /> PROJECT INTAKE / REVIEW</div>
        <h1>Make the brief<br /><em>clear before</em> the work begins.</h1>
        <p>Separate what the client said from what still needs an answer. Every confirmed point keeps its source.</p>
      </section>

      <div className="privacy-banner no-print" role="note">
        <div className="privacy-icon"><ShieldCheck size={18} /></div>
        <div><strong>Keep private details out.</strong> Remove names, emails, phone numbers and confidential information before pasting. Your draft stays in this browser.</div>
        <span className="privacy-lock">NO ACCOUNT · NO DATABASE</span>
      </div>

      <div className="workspace no-print">
        <section className="request-panel panel">
          <div className="panel-heading">
            <div><span className="step-label">01 / INTAKE</span><h2>The original request</h2></div>
            <button className="text-button" onClick={() => setRequestText(sampleRequest)}>Use example <ArrowRight size={14} /></button>
          </div>
          <label className="sr-only" htmlFor="request">Paste the client project request</label>
          <textarea
            id="request"
            maxLength={12000}
            value={requestText}
            onChange={(event) => setRequestText(event.target.value)}
            placeholder="Paste the client's message here..."
          />
          <div className="field-meta"><span>{requestText.length.toLocaleString()} / 12,000</span><span>Nothing is sent until you analyze</span></div>
          {pii.length > 0 && <div className="pii-warning" role="alert"><AlertTriangle size={16} /> This request may contain a {pii.join(" and ")}. Remove it before continuing.</div>}
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="primary-button analyze-button" onClick={analyze} disabled={loading || !requestText.trim()}>
            {loading ? <LoaderCircle className="spin" size={17} /> : <Sparkles size={17} />}
            {loading ? "Reviewing request" : "Review request"}
            {!loading && <ArrowRight size={16} />}
          </button>
          <div className="privacy-foot"><span className="tiny-dot" /> Draft for review. Check before sending.</div>
        </section>

        <section className="review-panel panel" aria-live="polite">
          <div className="panel-heading">
            <div><span className="step-label">02 / REVIEW</span><h2>What we know so far</h2></div>
            {result && <span className="count-badge">{points.filter((point) => point.label === "Confirmed").length} confirmed</span>}
          </div>
          {!result ? (
            <div className="empty-review"><div className="empty-symbol"><FileText size={22} /></div><strong>Your review will appear here</strong><span>Confirmed items include an exact quote. Unknowns stay open.</span></div>
          ) : (
            <>
              {notice && <div className="notice-line"><span className="notice-dot" />{notice}</div>}
              <div className="legend" aria-label="Point status legend">
                <span><i className="legend-mark confirmed-mark"><Check size={10} /></i>Confirmed</span>
                <span><i className="legend-mark unclear-mark"><HelpCircle size={10} /></i>Unclear</span>
                <span><i className="legend-mark missing-mark">?</i>Missing</span>
                <span><i className="legend-mark assumed-mark">A</i>Assumed</span>
              </div>
              <div className="point-list">
                {points.map((point) => (
                  <article className={`point-row ${point.label.toLowerCase()}`} key={point.id}>
                    <div className="point-main">
                      <span className={`status-pill ${point.label.toLowerCase()}`}>{point.label}</span>
                      <input aria-label={`Edit ${point.point}`} value={point.editedValue} onChange={(event) => updatePoint(point.id, { editedValue: event.target.value })} />
                    </div>
                    <div className="point-controls">
                      <label className="sr-only" htmlFor={`label-${point.id}`}>Change label for {point.point}</label>
                      <select id={`label-${point.id}`} value={point.label} onChange={(event) => updatePoint(point.id, { label: event.target.value as PointLabel, source: event.target.value === "Assumed" ? "assumption" : point.source })}>
                        <option>Confirmed</option><option>Unclear</option><option>Missing</option><option>Assumed</option>
                      </select>
                      <span className={`impact ${point.impact}`}>{point.impact} impact</span>
                    </div>
                    {point.quotedSpan && <button className="quote-link" onClick={() => { setSelectedQuote(point.quotedSpan); setSelectedSource(point.source); }}><span className="quote-mark">“</span>{point.quotedSpan}<span className="source-note">{point.source === "client reply" ? "reply" : "source"}</span></button>}
                    {(point.rationale || point.label === "Unclear" || point.label === "Missing") && <p className="point-note">{point.rationale || (point.label === "Missing" ? "Not mentioned in the request." : "Needs clarification before sign-off.")}</p>}
                  </article>
                ))}
              </div>
              {selectedQuote && <div className="source-preview"><div className="source-preview-heading"><span>{selectedSource.toUpperCase()} SOURCE</span><button aria-label="Close source preview" onClick={() => setSelectedQuote("")}><X size={14} /></button></div><p>{selectedIndex >= 0 ? <>{sourceText.slice(Math.max(0, selectedIndex - 48), selectedIndex)}<mark>{selectedQuote}</mark>{sourceText.slice(selectedIndex + selectedQuote.length, selectedIndex + selectedQuote.length + 48)}</> : <mark>{selectedQuote}</mark>}</p></div>}
            </>
          )}
        </section>
      </div>

      {result && <>
        <div className="lower-grid no-print">
          <section className="tool-panel questions-panel">
            <div className="section-head"><div><span className="step-label">03 / CLARIFY</span><h2>Questions worth asking</h2></div><span className="subtle-count">{questions.length} / 7</span></div>
            <p className="section-intro">The first three protect the biggest cost and timeline decisions.</p>
            <ol className="question-list">
              {questions.map((question, index) => <li key={question.id} className={index < 3 && question.impact === "high" ? "priority-question" : ""}>
                <span className="question-number">{String(index + 1).padStart(2, "0")}</span>
                <div><strong>{question.prompt}</strong><small>{question.whyWeAsk}</small></div>
                <span className={`impact ${question.impact}`}>{question.impact}</span>
              </li>)}
              {!questions.length && <li className="all-clear"><CheckCircle2 size={17} /> No open questions remain.</li>}
            </ol>
            <div className="button-row">
              <button className="outline-button" onClick={() => copyQuestions("whatsapp")}><MessageCircle size={15} /> WhatsApp</button>
              <button className="outline-button" onClick={() => copyQuestions("email")}><Copy size={15} /> Email</button>
            </div>
          </section>

          <section className="tool-panel brief-panel">
            <div className="section-head"><div><span className="step-label">04 / SHAPE</span><h2>Working brief</h2></div><span className="draft-stamp">DRAFT</span></div>
            <p className="section-intro">Confirmed facts only. Edit any field; unresolved items remain visible.</p>
            <div className="brief-fields">
              {decisionChecklist.map((item) => {
                const resolved = resolvedFor(item.category);
                const open = points.find((candidate) => candidate.category === item.category && (candidate.label === "Missing" || candidate.label === "Unclear"));
                // One input per resolved point; the first input keeps the same key in both branches so typing an answer keeps focus.
                return <div className="brief-field" key={item.category}><label htmlFor={`brief-${item.category}`}>{item.title}</label>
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
                </div>;
              })}
            </div>
            <div className="deliverables">
              <h3>Deliverables checklist</h3>
              {points.filter((point) => (point.category === "deliverable" || point.category === "feature") && point.label === "Confirmed").slice(0, 6).map((point) => <label key={`check-${point.id}`}><input type="checkbox" checked={point.verified} onChange={(event) => updatePoint(point.id, { verified: event.target.checked })} /><span>{capitalise(pointValue(point))}</span><small>Confirmed</small></label>)}
              {!points.some((point) => (point.category === "deliverable" || point.category === "feature") && point.label === "Confirmed") && <p className="muted-copy">No deliverables confirmed yet.</p>}
            </div>
          </section>
        </div>

        <section className="guided-panel no-print">
          <div className="section-head"><div><span className="step-label">05 / UNBLOCK</span><h2>Guided Defaults</h2></div><div className="assumption-counter"><span>{assumptions.filter((point) => !point.verified).length}</span> to verify</div></div>
          <p className="section-intro">Suggestions help move the brief forward; they stay Assumed until you verify them.</p>
          <div className="defaults-grid">
            {points.filter((point) => point.label === "Missing" || point.label === "Unclear").map((point) => {
              const defaults = defaultSuggestions[point.category];
              if (!defaults) return null;
              return <div className="default-card" key={`default-${point.id}`}>
                <div className="default-title"><span>{decisionChecklist.find((item) => item.category === point.category)?.title ?? point.point}</span><span className="status-pill missing">{point.label}</span></div>
                <div className="suggestion-row">{defaults.options.map((option) => <button key={option} className="suggestion-chip" onClick={() => acceptAssumption(point, option, defaults.reason)}>{option}</button>)}</div>
                <button className="help-link" onClick={() => { setHelperPointId(helperPointId === point.id ? null : point.id); setHelperAnswer(""); }} aria-expanded={helperPointId === point.id}><HelpCircle size={14} /> Not sure, help me <ChevronDown size={13} /></button>
                {helperPointId === point.id && <div className="guided-helper"><label htmlFor={`helper-${point.id}`}>{defaults.followup}</label><input id={`helper-${point.id}`} value={helperAnswer} onChange={(event) => setHelperAnswer(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") applyGuidedAnswer(point, defaults); }} placeholder="Type a short answer"/><button className="text-button" onClick={() => applyGuidedAnswer(point, defaults)} disabled={!helperAnswer.trim()}>Suggest default <ArrowRight size={13} /></button></div>}
              </div>;
            })}
          </div>
          {assumptions.length > 0 && <div className="assumptions-list"><h3><Sparkles size={15} /> Assumed, needs verification</h3>{assumptions.map((point) => <label className="assumption-row" key={`assumption-${point.id}`}><input type="checkbox" checked={point.verified} onChange={(event) => updatePoint(point.id, { verified: event.target.checked })} /><span><strong>{point.editedValue}</strong><small>{point.rationale}</small></span><span className="status-pill assumed">Assumed</span></label>)}</div>}
        </section>

        <section className="reply-panel no-print">
          <div className="section-head"><div><span className="step-label">06 / UPDATE</span><h2>Paste the client's reply</h2></div><span className="reply-kicker">New quote required</span></div>
          <div className="reply-action"><label className="sr-only" htmlFor="client-reply">Paste the client's reply</label><textarea id="client-reply" value={replyText} onChange={(event) => setReplyText(event.target.value)} placeholder="Paste their answer here. Matching phrases will be cited as client-reply sources."/><button className="primary-button" onClick={mergeReply} disabled={!replyText.trim()}><ArrowRight size={16} /> Merge reply</button></div>
        </section>

        <section className={`signoff-panel ${signoffReady ? "ready" : "locked"}`}>
          <div className="signoff-top"><div><span className="step-label">07 / CLIENT SIGN-OFF</span><h2>Agreed brief</h2></div><span className="gate-status">{signoffReady ? <><CheckCircle2 size={15} /> READY TO SHARE</> : <><ShieldCheck size={15} /> {unresolvedCount} OPEN · {assumptions.filter((point) => !point.verified).length} ASSUMED</>}</span></div>
          {!signoffReady ? <p className="gate-copy">Sign-off unlocks when every unclear or missing item is resolved and each assumption is checked.</p> : <>
            <p className="signoff-disclaimer">Draft for review. Check before sending.</p>
            <div className="signoff-document print-only">
              <div className="document-brand">BRIEFREADY <span>AGREED PROJECT BRIEF</span></div>
              <h3>Project agreement</h3>
              <p className="document-date">Version date: {new Date().toLocaleDateString()}</p>
              <dl>{decisionChecklist.map((item) => { const sources = resolvedFor(item.category).filter((point) => point.label === "Confirmed" && point.quotedSpan); return <div key={`signoff-${item.category}`}><dt>{item.title}</dt><dd>{valueFor(item.category)}{sources.map((point) => <small key={`src-${point.id}`}>Source: “{point.quotedSpan}” ({point.source})</small>)}</dd></div>; })}</dl>
              {assumptions.length > 0 && <div className="document-assumptions"><h4>Verified assumptions</h4>{assumptions.map((point) => <p key={`sign-${point.id}`}>{point.editedValue} <small>Assumed · {point.rationale}</small></p>)}</div>}
              <div className="document-deliverables"><h4>Deliverables checklist</h4>{points.filter((point) => (point.category === "deliverable" || point.category === "feature") && point.label === "Confirmed").map((point) => <p key={`deliverable-${point.id}`}>☐ {capitalise(pointValue(point))}</p>)}{!points.some((point) => (point.category === "deliverable" || point.category === "feature") && point.label === "Confirmed") && <p>To be confirmed</p>}</div>
              <div className="approval-line"><span>Client approval</span><span>Date</span></div>
            </div>
            <div className="export-actions no-print">
              <button className="outline-button" onClick={() => window.print()}><ArrowDownToLine size={15} /> PDF / Print</button>
              <button className="outline-button" onClick={() => exportBrief("markdown")}><FileText size={15} /> Markdown</button>
              <button className="outline-button" onClick={() => exportBrief("email")}><Copy size={15} /> Email</button>
              <button className="outline-button" onClick={() => exportBrief("whatsapp")}><MessageCircle size={15} /> WhatsApp</button>
            </div>
          </>}
        </section>
      </>}

      <footer className="site-footer no-print"><span>BRIEFREADY <i>·</i> NO QUOTE, NO CLAIM</span><span>{copied || "Your draft is stored only in this browser."}</span></footer>
      <span className="sr-only" role="status">{copied}</span>
    </main>
  );
}