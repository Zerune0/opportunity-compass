import type { Metadata } from "next";
import { DraftNotice } from "../DraftNotice";

export const metadata: Metadata = { title: "Terms (draft) · Opportunity Compass" };

export default function TermsPage() {
  return (
    <article className="rpg-stack rpg-stack--loose">
      <header className="rpg-head crt"><h1>Terms of Use</h1><DraftNotice doc="terms" /></header>
      <ul className="rpg-list">
        <li>Opportunity Compass helps you find opportunities and plan for them. It is planning support, not advice from an organizer.</li>
        <li>&ldquo;Within reach&rdquo; means your time, budget, transport and devices appear to fit. It is not a prediction of admission, and nothing here guarantees a place, a scholarship or a result.</li>
        <li>Opportunity details are checked by a person against the official page on the date shown, but organizers can change them. Always confirm on the official page before you apply.</li>
        <li>Anything the official page does not state is shown as unknown. We do not guess.</li>
        <li>You can always apply directly on the official page. Nothing in the app is required to apply.</li>
        <li>Do not use the app to collect other people&apos;s information or to contact students outside the features provided.</li>
        <li>You can stop using the app and delete your account at any time.</li>
      </ul>
    </article>
  );
}
