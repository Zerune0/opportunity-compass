import type { Metadata } from "next";
import Link from "next/link";
import { DraftNotice } from "../DraftNotice";

export const metadata: Metadata = { title: "Privacy Policy (draft) · Opportunity Compass" };

export default function PrivacyPage() {
  return (
    <article className="rpg-stack rpg-stack--loose">
      <header className="rpg-head crt"><h1>Privacy Policy</h1><DraftNotice doc="privacy" /></header>
      <section className="rpg-stack">
        <h2>Without an account</h2>
        <p>Everything you enter (profile, evidence, Quest Journal, materials) stays in this browser. We do not receive it. You can export or delete it on <Link href="/data">Your data</Link>.</p>
      </section>
      <section className="rpg-stack">
        <h2>With an account</h2>
        <ul className="rpg-list">
          <li><strong>What we keep:</strong> your email address (to send sign-in links), your age group (13–17 or 18+; not your birth date), the versions of these documents you agreed to, and the data you choose to sync: profile, saved opportunities, Quest Journal, materials, route plans and view preference.</li>
          <li><strong>Sensitive details</strong> (date of birth, status labels such as first-generation or low-income, transport note) stay in your browser unless you turn on syncing for them, and you can turn it off again.</li>
          <li><strong>Why:</strong> only to let you use the same data on another device. We do not sell data, show ads or build rankings of students.</li>
          <li><strong>Who can see it:</strong> only you. The database refuses anyone else&apos;s requests for your rows. Organizers never see individual students; any count of fewer than 10 people is not shown.</li>
          <li><strong>Where:</strong> a hosted database service (Supabase). Region and retention of backups are listed here once chosen.</li>
          <li><strong>Deleting:</strong> deleting your account on the Account page removes your account and everything synced to it at once; backups expire within 30 days.</li>
          <li><strong>Age:</strong> accounts are for people aged 13 and older. If you are younger, you can still use everything without an account.</li>
        </ul>
      </section>
      <section className="rpg-stack">
        <h2>Error reports</h2>
        <p>When a page breaks, your browser may send an error report to an error-monitoring service (Sentry) so we can fix it. A report contains only the error message, the code location, the page address without anything after &quot;?&quot; or &quot;#&quot;, your browser and system type, and the time.</p>
        <p>The site never adds what you typed or your saved data to a report. Before a report is sent, quoted text, email addresses and long numbers are removed from the error message, and it is shortened. Reports do not include your email address, cookies or the page you came from; the service is set not to store your IP address, and we do not record your screen. Reports are kept for up to 30 days.</p>
      </section>
      <section className="rpg-stack">
        <h2>Contact</h2>
        <p>Contact details will be added before accounts are switched on.</p>
      </section>
    </article>
  );
}
