import Link from "next/link";
import { InfoTip } from "@/components/rpg/InfoTip";
import { isDemoMode } from "@/lib/data";
import { T } from "@/components/rpg/translation";
import type { MessageKey } from "@/messages/catalog";

const steps: [href: string, title: MessageKey, note: MessageKey][] = [
  ["/passport", "home.demo.step1.title", "home.demo.step1.note"],
  ["/quests", "home.demo.step2.title", "home.demo.step2.note"],
  ["/map", "home.demo.step3.title", "home.demo.step3.note"],
  ["/journal", "home.demo.step4.title", "home.demo.step4.note"],
];

/** Server-rendered in English; each `T` leaf switches to the chosen language after loading (components/rpg/translation.tsx). */
export default function Home() {
  // 正式模式下主办方页没有示例场景，只有导入名单的入口（C1）。
  const organizerLabel: MessageKey = isDemoMode() ? "home.links.organizerDemo" : "home.links.organizerImport";
  // 正式模式下首页不放 Connect 入口：本地示例演示只在演示模式里有意义，真实 Connect 等有审核人员后再开放。
  const showConnect = isDemoMode();
  return (
    <div className="rpg-stack home-refresh">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="rpg-stack home-intro">
        <p className="home-eyebrow"><T id="home.eyebrow" /></p>
        <h1 id="home-title"><T id="home.title.line1" /><br /><span><T id="home.title.line2" /></span></h1>
        <p className="home-description"><T id="home.description" /></p>
        <div className="rpg-row home-actions">
          <Link href="/quests" className="rpg-button rpg-button--primary"><T id="home.cta.explore" /> <span aria-hidden="true">→</span></Link>
          <Link href="/passport" className="rpg-button rpg-button--secondary"><T id="home.cta.demo" /></Link>
        </div>
        <p className="rpg-small rpg-muted"><T id="home.noAccount" /></p>
        </div>
        <aside className="rpg-card home-demo-preview">
          <p className="rpg-tag rpg-tag--warning"><T id="Sample" /></p>
          <h2><T id="home.demo.summary" /></h2>
          <ol className="rpg-list">
            {steps.map(([href, title]) => <li key={title}><Link href={href}><T id={title} /></Link></li>)}
          </ol>
        </aside>
      </section>

      <section aria-labelledby="journey-title" className="rpg-stack">
        <h2 id="journey-title"><T id="home.journey.title" /></h2>
        <div className="home-journey">
          <article><span className="home-number" aria-hidden="true">01</span><h3><T id="home.journey.discover.title" /></h3><p><T id="home.journey.discover.body" /></p><Link href="/quests"><T id="home.journey.discover.link" /> →</Link></article>
          <article><span className="home-number" aria-hidden="true">02</span><h3><T id="home.journey.understand.title" /></h3><p><T id="home.journey.understand.body" /></p><Link href="/quests"><T id="home.journey.understand.link" /> →</Link></article>
          <article><span className="home-number" aria-hidden="true">03</span><h3><T id="home.journey.prepare.title" /></h3><p><T id="home.journey.prepare.body" /></p><Link href="/map"><T id="home.journey.prepare.link" /> →</Link></article>
        </div>
      </section>

      <details className="home-demo">
        <summary><T id="home.demo.summary" /> <span className="rpg-muted"> · <T id="home.demo.count" /></span></summary>
        <ol className="home-demo-steps">{steps.map(([href, title, note]) => <li key={title}><Link href={href}><T id={title} /></Link><p className="rpg-muted"><T id={note} /></p></li>)}</ol>
        <p className="rpg-small rpg-muted"><T id="home.demo.boundary" /></p>
      </details>

      <section className="home-footer-note rpg-stack" aria-labelledby="boundaries-title">
        <h2 id="boundaries-title"><T id="home.boundaries.title" /></h2>
        <p><T id="home.boundaries.short" /><InfoTip labelId="home.boundaries.tip"><T id="home.boundaries.body" /></InfoTip></p>
        <div className="rpg-row"><Link href="/passport"><T id="Skill Passport" /></Link><Link href="/journal"><T id="Quest Journal" /></Link><Link href="/organizer"><T id={organizerLabel} /></Link>{showConnect && <Link href="/connect"><T id="home.links.connectDemo" /></Link>}<Link href="/data"><T id="home.links.exportData" /></Link></div>
      </section>
    </div>
  );
}
