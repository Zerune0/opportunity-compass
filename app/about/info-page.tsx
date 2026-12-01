"use client";
import Link from "next/link";
import { chooseLanguage, useTranslation } from "@/components/rpg/translation";
import { LEGAL_IS_DRAFT } from "@/lib/auth/legal";
import { aboutCopy, guideCopy } from "./info-content";

export function InfoPage({ page }: { page: "about" | "guide" }) {
    const { locale } = useTranslation();
    const language = locale === "zh" ? "zh" : "en";
    const zh = language === "zh";
    const copy = (page === "about" ? aboutCopy : guideCopy)[language];
    return <div className="rpg-stack rpg-stack--loose" lang={language} style={{ maxWidth: "72ch", marginInline: "auto", minWidth: 0, overflowWrap: "anywhere" }}>
        <nav className="rpg-row" aria-label={zh ? "介绍与指南" : "About and guide"}>
            <Link href="/about" aria-current={page === "about" ? "page" : undefined}>{zh ? "关于本站" : "About"}</Link>
            <Link href="/guide" aria-current={page === "guide" ? "page" : undefined}>{zh ? "使用指南" : "Guide"}</Link>
            <Link href="/quests">Quest Board</Link>
        </nav>
        <div className="rpg-row" role="group" aria-label={zh ? "本页语言" : "Page language"}>
            <button type="button" className="rpg-button rpg-button--secondary" lang="en" aria-pressed={locale === "en"} onClick={() => chooseLanguage("en")}>English</button>
            <button type="button" className="rpg-button rpg-button--secondary" lang="zh" aria-pressed={locale === "zh"} onClick={() => chooseLanguage("zh")}>中文</button>
        </div>
        {locale === "es" && <p className="rpg-small rpg-muted">This page is available in English and Chinese. The English version is shown here.</p>}
        <header className="rpg-stack"><h1>{copy.title}</h1><p>{copy.intro}</p></header>
        {copy.sections.map(section => <section className="rpg-card rpg-stack" id={section.id} key={section.title} style={{ minWidth: 0 }}>
            <h2>{section.title}</h2>
            {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            {section.href && <p><Link href={section.href}>{section.link}</Link></p>}
        </section>)}
        {LEGAL_IS_DRAFT && <p role="note" className="rpg-muted">{zh ? "账号相关条款仍为审阅中的草稿，账号注册保持关闭；你仍可使用本地功能。" : "Account terms are still drafts under review and registration stays closed. Local features remain available."}</p>}
        <nav className="rpg-row" aria-label={zh ? "数据与政策" : "Data and policies"}>
            <Link href="/data">{zh ? "你的数据" : "Your data"}</Link>
            <Link href="/account">{zh ? "账号开放情况" : "Account availability"}</Link>
            <Link href="/legal/privacy">{zh ? "隐私政策" : "Privacy"}</Link>
            <Link href="/legal/terms">{zh ? "使用条款" : "Terms"}</Link>
        </nav>
    </div>;
}
