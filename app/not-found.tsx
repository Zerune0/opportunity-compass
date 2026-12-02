import Link from "next/link";
import { QuestCard } from "@/components/rpg";
import { T } from "@/components/rpg/translation";
import { DocumentTitle } from "@/components/rpg/site-language";

export default function NotFound() {
  return (
    <div className="rpg-stack rpg-stack--loose">
      <DocumentTitle id="site.title.notFound" />
      <header className="rpg-head crt">
        <h1><T id="site.notFound.title" /></h1>
        <p><T id="site.notFound.body" /></p>
      </header>
      <QuestCard>
        <span className="rpg-row">
          <Link className="rpg-button rpg-button--primary" href="/quests"><T id="site.notFound.browse" /></Link>
          <Link className="rpg-button rpg-button--secondary" href="/"><T id="site.error.home" /></Link>
        </span>
      </QuestCard>
    </div>
  );
}
