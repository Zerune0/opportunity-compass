import Link from "next/link";
import { QuestCard } from "@/components/rpg";

export default function NotFound() {
  return (
    <div className="rpg-stack rpg-stack--loose">
      <header className="rpg-head crt">
        <h1>Page not found</h1>
        <p>This address does not match any page. The opportunity may have been removed or the link may be mistyped.</p>
      </header>
      <QuestCard>
        <span className="rpg-row">
          <Link className="rpg-button rpg-button--primary" href="/quests">Browse opportunities</Link>
          <Link className="rpg-button rpg-button--secondary" href="/">Go to the home page</Link>
        </span>
      </QuestCard>
    </div>
  );
}
