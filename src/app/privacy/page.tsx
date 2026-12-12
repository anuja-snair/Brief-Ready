import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy | BriefReady",
  description: "What BriefReady stores, where, and who can see it.",
};

export default function PrivacyPage() {
  return (
    <main className="shell legal">
      <header className="bar">
        <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">B</span>BriefReady</Link>
      </header>
      <article className="screen">
        <h1>Privacy</h1>
        <p className="lede">BriefReady is built so that your briefs are yours: only you can see them. This page explains exactly what is stored and where.</p>
        <p className="fine">Last updated 12 December 2026.</p>

        <h2>If you use BriefReady as a guest</h2>
        <p>Your briefs are saved only in your own browser on this device. They are never sent to our database, and nobody else can see them, including us. Clearing your browser data removes them.</p>

        <h2>If you sign in with Google</h2>
        <p>You can sign in with Google or with an email and password. From Google we receive your name and email address, and we never see your Google password. If you use a password, it is stored only as a secure hash by Supabase, our sign-in provider, and we can never read it. We use your name and email only to sign you in and to show whose account is open.</p>
        <p>So you can switch between accounts, this browser remembers the name and email of accounts used on it, and keeps each signed-in account&apos;s sign-in session, the same way it keeps the session of the account that is open. It never stores a password. Signing out of an account removes its session from this browser, and you can remove an account from the list on the Choose an account screen.</p>
        <p>Your briefs (the request you paste, the review, your edits and the client replies you add) are stored in your private account in a Supabase database hosted in Mumbai, India. Database security rules make sure each account can only read and change its own briefs.</p>

        <h2>When you review a request</h2>
        <p>To review a request, its text is sent to an AI model run by Groq, which returns the list of points. We do not keep a copy of the text on our server, and our server logs never contain it. If the AI service is unavailable, the review runs on our own rules instead and the text is not sent anywhere.</p>
        <p>Please leave out names, phone numbers and email addresses when you paste a request. BriefReady warns you if it spots any.</p>

        <h2>What we never do</h2>
        <ul>
          <li>We do not sell or share your data.</li>
          <li>We do not show ads or use tracking cookies.</li>
          <li>We do not use your briefs to train AI models.</li>
        </ul>

        <h2>Deleting your data</h2>
        <p>You can delete any brief, or all of them, at any time from My briefs. To delete your account and everything in it, email <a href="mailto:anujasajeevnair0981@gmail.com">anujasajeevnair0981@gmail.com</a> and we will remove it within 7 days.</p>

        <p className="legal-back"><Link href="/">Back to BriefReady</Link></p>
      </article>
    </main>
  );
}
