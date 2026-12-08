import type { Metadata } from "next";
import Link from "next/link";
import { T } from "@/components/rpg/translation";
import { isDemoMode } from "@/lib/data";
import { connectMetadata } from "./unavailable";

export const metadata: Metadata = connectMetadata(isDemoMode(), {
  title: "Connect (Local demo) · Opportunity Compass",
  description:
    "A local demo of how opportunities could be posted and how students could choose what to share. The publishers are fictional samples and no one is contacted.",
});

/** Connect 首页（server component）：只链接两个本地演示页面。界面文字用 <T> 客户端小叶子翻译。 */
export default function ConnectPage() {
  if (!isDemoMode()) return null;
  return (
    <div className="rpg-stack">
      <header className="rpg-head crt">
        <h1 className="text-2xl font-bold">
          <T id="connect.home.title" />
        </h1>
        <p className="text-gray-700">
          <T id="connect.home.intro" />
        </p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2">
        <li className="rpg-card">
          <h2 className="text-lg font-semibold">
            <Link href="/connect/create" className="inline-flex min-h-11 items-center">
              <T id="connect.name.quest_creator" />
            </Link>
          </h2>
          <p className="text-sm text-gray-700">
            <T id="connect.home.creator_desc" />
          </p>
        </li>
        <li className="rpg-card">
          <h2 className="text-lg font-semibold">
            <Link href="/connect/talent" className="inline-flex min-h-11 items-center">
              <T id="connect.name.talent_board" />
            </Link>
          </h2>
          <p className="text-sm text-gray-700">
            <T id="connect.home.talent_desc" />
          </p>
        </li>
      </ul>
      <section className="rpg-card">
        <h2><T id="data.row.share_settings" /></h2>
        <p><T id="connect.home.talent_desc" /></p>
        <Link href="/connect/talent#share-heading" className="rpg-button rpg-button--secondary">
          <T id="connect.talent.share_heading" />
        </Link>
      </section>
    </div>
  );
}
