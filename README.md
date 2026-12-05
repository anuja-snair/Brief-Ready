# BriefReady

Paste a client's vague project request and get a draft brief you can check, send and get approved.

**Live site:** https://brief-ready-orcin.vercel.app

BriefReady sorts every point in a request into **Confirmed**, **Unclear**, **Missing** or **Assumed**, quotes the client's own words as evidence, and writes the questions to send back. When the client replies, paste their answer and the brief updates until it is ready for sign-off.

Its hard rule is **no quote, no claim**: a point is Confirmed only if its exact words appear in the request or the client's reply. Suggestions stay labelled Assumed until the user ticks them, and never become Confirmed automatically.

Built by team **Nexora** (Anuja S Nair and Srihari Krishnakumar) for CodeCrafters India 2026.

## How it works

1. **Paste the request.** The client's message, exactly as it arrived.
2. **Review.** Stated phrases are highlighted in mint and vague ones in yellow. Settle open items with Guided Defaults: pick a suggestion, type your own, or ask for help.
3. **Share.** Copy the questions as a WhatsApp message or email and send them through the channel the client already uses. Paste their reply to update the brief. When nothing is open and every assumption is ticked, the agreed brief unlocks as PDF, WhatsApp text, email or Markdown.

Only the user (the freelancer or agency) works in BriefReady. Briefs are saved under **My briefs** in the user's own browser, visible only to them. There are no accounts and no database.

## Features

- Highlighted request; click any quote to see where it appears
- Confirmed / Unclear / Missing / Assumed labels, checked by an exact-quote verifier
- Vague-term detection ("modern", "ASAP", "like Zomato", budgets without a currency)
- A check against 12 decisions every project needs (pages, deadline, budget, content owner, payments, domain, definition of done and more)
- Guided Defaults and "Accept their wording"
- Up to 7 impact-ranked client questions, as WhatsApp text or email
- Editable draft brief and deliverables checklist
- Client-reply merge that understands labelled lines, numbered answers and plain sentences
- Automatic step-to-step flow
- Agreed brief with approval lines, exportable as PDF, WhatsApp, email or Markdown
- My briefs: saved in the browser, to reopen, edit or delete
- Rules-only fallback when the AI service is unavailable
- Warnings when a request contains an email address or phone number

## Tech stack

| Part | Used |
| --- | --- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS |
| Hosting | Vercel |
| AI | Groq API, model `openai/gpt-oss-120b` |
| Dates | chrono-node |
| Tests | Vitest, Playwright |

### The hybrid engine (`src/lib`)

| File | Role |
| --- | --- |
| `groq.ts` | Calls Groq for candidate points (JSON output, 12-second timeout) and falls back to the rules if it fails |
| `verify.ts` | Keeps a point Confirmed only if its quote is an exact substring of the source |
| `rules.ts` | Vague-term list, date and currency checks, 12-decision checklist, client questions, rules-only analysis |
| `reply-merge.ts` | Reads the client's reply and updates matching points |
| `messages.ts` | WhatsApp, email, text and Markdown versions of the questions and the brief |
| `history.ts` | My briefs, saved in the browser's local storage |

## Run locally

Install Node.js 20 or newer, then from this folder run:

```bash
npm install
npm run dev
```

Open the local address printed by Next.js. To turn on AI analysis, create a file called `.env.local` with your own Groq API key:

```text
GROQ_API_KEY=your-key
GROQ_MODEL=openai/gpt-oss-120b   # optional; this is the default
```

Without a key, or if Groq fails or times out, the app uses the rules-only analyzer and says so. The key is read only on the server. Never commit `.env.local`.

## Checks

```bash
npm test           # 38 Vitest tests
npm run typecheck
npm run build
```

The tests cover the verifier, the rule engine, Groq handling with mocked responses, reply reading, message formats and saved briefs. The examples in `tests/` are written by the team and are not real client data.

## Privacy and safety

- The request is sent to the AI model as untrusted data, which guards against prompt injection, and the model's output is shown as plain text, never HTML.
- Requests are limited to 12,000 characters. The API has a per-IP rate limit of 12 requests a minute, held in memory on each server instance.
- Briefs are stored only in the user's browser. Server logs never contain the request text.

## Known limitations

- Saved briefs don't sync across devices, and clearing browser data removes them.
- Reply reading is rule-based, so unusual phrasing may not match the right item.
- Rules-only mode is less accurate than AI analysis.
- English requests only.

## AI assistance

We used Claude (by Anthropic) to help write, test and debug the code and to draft documentation. We made the product decisions, reviewed and tested what it produced, and are responsible for the result.
