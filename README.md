# BriefReady

Paste a client's vague project request and get a brief you can check, send and get approved.

**Live site:** https://brief-ready-orcin.vercel.app

BriefReady sorts every point in a request into **Confirmed**, **Unclear**, **Missing** or **Assumed**, quotes the client's own words as evidence, and writes the questions to send back. When the client replies, paste their answer and the brief updates until it is ready for sign-off.

Its hard rule is **no quote, no claim**: a point is Confirmed only if its exact words appear in the request or the client's reply. Suggestions stay labelled Assumed until the user ticks them, and never become Confirmed automatically.

Built by team **Nexora** (Anuja S Nair and Srihari Krishnakumar) for CodeCrafters India 2026.

## How it works

1. **Paste the request.** The client's message, exactly as it arrived, in English, Hindi, Malayalam, Tamil or Hinglish.
2. **Review.** Stated phrases are highlighted in mint and vague ones in yellow. Settle open items with Guided Defaults: pick a suggestion, type your own, or ask for help.
3. **Share.** Copy the questions as a WhatsApp message or email, in English or the client's language. Paste their reply to update the brief. When nothing is open and every assumption is ticked, the agreed brief unlocks as PDF, WhatsApp text, email or Markdown, in English or the client's language.

Only the user (the freelancer or agency) works in BriefReady. Signed in, briefs are saved in a private account and open on any device. As a guest, they stay in the browser.

## What's new in Round 3

### 1. Accounts with private, cloud-saved briefs

- **Sign-in page** with Google (through Supabase Auth), email and password, or **Continue as a guest**.
- **Private by design:** briefs are stored in Supabase with row-level security, so each account can only read and change its own rows. The browser uses only the publishable key.
- **Any device:** sign in on a phone and the same briefs are there.
- **Move browser briefs into the account:** after signing in, BriefReady offers to move briefs saved as a guest. Moving twice never creates copies.
- **Several accounts on one device:** the menu under your name lists them. Switch instantly, **Add another account**, or **Sign out** of one while the others stay signed in. Signed-out accounts can be removed from the list.
- **Safe saving:** changes save automatically. If the connection drops, they are kept in the browser, retried, and saved when you are back online. The browser warns before closing with unsaved changes.

### 2. Brief versions and change history

- Every review, client reply and burst of edits is saved as a **version** (up to 20 per brief), with what changed.
- **Compare** any two versions side by side, item by item.
- **Restore** an earlier version. Restoring adds a new version, so nothing is ever lost.
- Open the history from **My briefs → Versions** on any brief.

### 3. Requests in Hindi, Malayalam, Tamil and Hinglish

- **Detects the client's language** from the script, or from common Hinglish words.
- **BriefReady stays in English** for the user. Quotes keep the client's exact words as proof, and an **English translation** is shown beside the request, each quote and each answer. A switch turns the translations off.
- **Questions in the client's language:** fixed, reviewed wording that quotes the client's own words back. Nothing in the message to the client is machine-translated.
- **Vague words in every language:** "जल्दी", "jaldi", "വേഗം", "சீக்கிரம்", "अगले महीने", "മോഡേൺ" and more are flagged and asked about.
- **Website language:** for a non-English client, BriefReady asks which language the site or app should be in.
- **Agreed brief in either language:** fully in the client's language, or fully in English (translated by AI, and held back until every item is translated).
- When the AI isn't sure what the client meant, BriefReady **asks the client** rather than guessing.

## Features

- Highlighted request; click any quote to see where it appears
- Confirmed / Unclear / Missing / Assumed labels, checked by an exact-quote verifier
- Vague-term detection ("modern", "ASAP", "next month", "would be nice", "like Zomato", budgets without a currency)
- Understands "no" and "don't want": exclusions are listed under **Not included**, and a request that contradicts itself is asked about
- A client reply can change something already agreed ("8 pages instead of 5"); the change is recorded
- A check against the decisions every project needs (goal, deliverable, pages, features, design, content owner, deadline, budget, platform, payments, domain and hosting, definition of done, and site language when relevant)
- Guided Defaults and "Accept their wording"
- Up to 7 impact-ranked client questions as WhatsApp text or email, with no question asked twice
- Editable draft brief and deliverables checklist
- Client-reply merge that understands labelled lines, numbered answers (also when the client answers in parts), lists under an answer, and plain sentences
- Agreed brief with approval lines, as PDF, WhatsApp, email or Markdown
- My briefs: open, see versions of, or delete any brief (with a confirmation)
- Click the BriefReady logo to start a new brief
- Rules-only fallback when the AI service is unavailable
- Warnings when a request contains an email address or phone number

## Architecture

```text
Browser (Next.js page, React)
  ├─ Review, questions, reply merge, versions, messages   → src/lib (runs in the browser)
  ├─ Saved briefs: guest → localStorage | signed in → Supabase (row-level security)
  └─ Server routes (Vercel)
       ├─ /api/analyze    → Groq (gpt-oss-120b) → exact-quote verifier → rules fallback
       └─ /api/translate  → Groq, English for the client's words
```

| Part | Used |
| --- | --- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS |
| Hosting | Vercel |
| Accounts and storage | Supabase Auth (Google, email and password) and Postgres with row-level security, Mumbai region |
| AI | Groq API, model `openai/gpt-oss-120b` |
| Dates | chrono-node |
| Tests | Vitest, Playwright |

### Code (`src/lib`)

| File | Role |
| --- | --- |
| `groq.ts` | Calls Groq for candidate points and translations (JSON output, 12-second timeout) and falls back to the rules if it fails |
| `verify.ts` | Keeps a point Confirmed only if its quote is an exact substring of the source |
| `rules.ts` | Vague terms in five languages, date and currency checks, the decision checklist, client questions, rules-only analysis |
| `reply-merge.ts` | Reads the client's reply and updates matching points |
| `messages.ts` | WhatsApp, email, text and Markdown versions of the questions and the brief, in English or the client's language |
| `language.ts` | Language detection and the fixed client-facing wording for Hindi, Hinglish, Malayalam and Tamil |
| `versions.ts` | Versions, comparison and restore |
| `history.ts` | Saved briefs and their status |
| `cloud.ts`, `supabase.ts` | Reading and writing briefs in Supabase |
| `use-brief-store.ts` | Guest or account storage, automatic saving with retries, sign-in, switching accounts |
| `known-accounts.ts` | Accounts used on this device, for switching |

## Run locally

Install Node.js 20 or newer, then from this folder run:

```bash
npm install
npm run dev
```

Open the local address printed by Next.js. Settings go in a file called `.env.local` (see `.env.example`). Never commit it.

```text
GROQ_API_KEY=your-key                       # optional: AI analysis and translation
GROQ_MODEL=openai/gpt-oss-120b              # optional; this is the default
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co           # optional: accounts
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key           # optional: accounts
```

- Without a Groq key, the app uses the rules-only analyzer and says so. The key is read only on the server.
- Without the Supabase settings, the app runs in guest mode only.

### Setting up accounts (Supabase)

1. Create a Supabase project. In **SQL Editor**, run `supabase/setup.sql`. It creates the `briefs` table, turns on row-level security with one policy each for read, insert, update and delete, and gives no access to signed-out visitors.
2. **Authentication → URL Configuration:** set the Site URL to your site, and add `https://your-site/**` and `http://localhost:3000/**` as redirect URLs.
3. **Google sign-in:** create an OAuth client (Web application) in Google Cloud, add `https://<project>.supabase.co/auth/v1/callback` as the redirect URI, then paste the client ID and secret under **Authentication → Sign In / Providers → Google**.
4. **Email and password:** under **Authentication → Sign In / Providers**, turn **Confirm email** off unless you connect your own email service (custom SMTP). Supabase's built-in email only reaches your own team, at 2 emails an hour.
5. Put the project URL and publishable key in `.env.local`, or in your Vercel project's environment variables. Never use the secret key in the app.

## Testing

### Automated

```bash
npm test           # 115 Vitest tests
npm run typecheck
npm run build
```

The tests cover:
- the exact-quote verifier and the rule engine
- Groq handling, with mocked responses
- language detection, vague words and client wording in all four languages
- reply reading, including answers in parts, lists, and plain replies in Hindi, Malayalam and Tamil
- message and brief formats in both languages
- versions, compare and restore
- saved briefs, cloud storage and switching accounts

`tests/stress.test.ts` runs five hard client scenarios:
1. **A contradiction:** "with online payments… Actually, I don't want online payments". It is asked about, never confirmed.
2. **An extremely vague request:** "modern, attractive, affordable and ASAP". Nothing is confirmed that can't be quoted.
3. **A changed requirement:** "we now need 8 pages instead of 5". The agreed item is updated, and the old value is kept in its note and in the version history.
4. **A Hinglish request:** the client's words are kept, and the vague ones are asked about.
5. **A long request** with exclusions ("No blog needed", "no mobile app for now"), a full date and a budget in rupees.

A plain "no" ("No online payments please") answers the question instead of confirming the opposite, even when the AI misreads it.

The examples in `tests/` are written by the team and are not real client data. Each screen was also checked in a browser with Playwright, on desktop and phone sizes.

### Manual

- Accounts: Google sign-in, briefs moved from the browser, the same briefs on a phone, and a second person's account seeing none of them.
- Full runs in English, Hindi, Malayalam, Tamil and Hinglish: request, questions, client reply, and the agreed brief downloaded in both languages.
- Client replies answered in parts, with lists, and with answers out of order.
- Reliability, checked in a browser:
  - empty or whitespace-only input can't be submitted, and "asdf" is refused with a clear message
  - input stops at 12,000 characters
  - double-clicking Review creates one brief, not two
  - starting a new brief while a review is running discards the old review
  - refreshing reopens the same brief on the same step
  - pasting the same client reply twice is refused, and a reply that answers nothing says so
  - deleting the open brief, then refreshing, starts a clean page
  - with the AI service unreachable, the review still runs on the built-in rules

### With real users

BriefReady was tested by students and two or three freelancers, using requests in Malayalam, Hindi, Hinglish and English. Native speakers checked the client-facing wording. Changes made after testing include:
- the option to download the agreed brief **fully in English** for a non-English client
- **English translations beside the client's words**, so a user who doesn't read the client's language can still follow the brief
- the **website language** question
- asking the client when a phrase is unclear, instead of showing confidence labels
- tidier list answers, "app" instead of "website" for app-only projects, and one question for "would be nice"

## Privacy and safety

- The request is sent to the AI model as untrusted data, which guards against prompt injection, and the model's output is shown as plain text, never HTML.
- Requests are limited to 12,000 characters. Both server routes have a per-IP rate limit of 12 requests a minute.
- Row-level security keeps every account's briefs private. Server logs never contain the request text.
- Passwords are handled by Supabase and never stored by BriefReady. See the [privacy page](https://brief-ready-orcin.vercel.app/privacy).

## Known limitations

- Reply reading is rule-based, so unusual phrasing may not match the right item.
- Rules-only mode is less accurate than AI analysis, and it reads only part of a non-English request.
- No email confirmation or "Forgot password?" until a custom email service is connected.
- Only the four Indian languages listed above.

## Roadmap

- **Email:** connect a custom email service for email confirmation and password reset.
- **More languages:** Kannada, Telugu, Bengali and Marathi, with native-speaker-reviewed wording.
- **Client approval link:** let the client approve the brief from a link instead of signing a PDF.
- **Quote and timeline:** turn the agreed brief into a first quote and milestones.
- **Teams:** share briefs with a teammate in an agency.
- **WhatsApp:** send questions and read replies without copy and paste.

## AI assistance

We used Claude (by Anthropic) as an assistant while building BriefReady.
