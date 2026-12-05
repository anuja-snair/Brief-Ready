# BriefReady

BriefReady turns one project request into an evidence-backed review. Its hard rule is **no quote, no Confirmed**: every Confirmed point must cite an exact substring from the request or the client's reply. Assumptions remain separate and never become Confirmed automatically.

## Run locally

Install Node.js 20 or newer, then from this folder run:

```bash
npm install
npm run dev
```

Open the local address printed by Next.js. Add a Groq API key to `.env.local` to enable LLM extraction:

```text
GROQ_API_KEY=your-key
GROQ_MODEL=openai/gpt-oss-120b   # optional; this is the default
```

Without a key, or if Groq fails or times out, the app uses the deterministic rules-only analyzer. The API key is read only by the server route.

## Product behavior

- 12-decision checklist, vague-term flags, date parsing, and email/phone warnings.
- Editable point labels and brief fields; exact-quote verification on model results and manual Confirmed changes.
- Impact-ranked questions with Email and WhatsApp copy formats.
- Guided Defaults are visibly Assumed, need user verification, and stay distinct from Confirmed.
- Click a quote to inspect its source; paste a client reply to merge newly quoted decisions.
- Sign-off is locked while any Unclear/Missing points remain or any assumption is unchecked. Ready briefs support print/PDF, Markdown, Email and WhatsApp.
- Drafts persist in browser localStorage and can be removed with Clear. Analysis input is not written to application storage or logs.

## Checks

```bash
npm test
npm run typecheck
npm run build
```

The focused verifier tests cover exact quotes, missing/invented quotes, and the no-auto-promotion rule. The 20-request benchmark is intentionally not fabricated: add the team's consented, anonymized real requests and expected labels before reporting accuracy. `tests/research-fixtures.example.json` contains synthetic examples only and must not be presented as research evidence.

The API uses a per-process in-memory rate limit (12 requests/minute per forwarded IP) suitable for local development. For multi-instance production hosting, replace it with a shared rate-limit store. Do not commit `.env.local` or real client requests.