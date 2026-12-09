import type { Metadata } from "next";
import Link from "next/link";
import { T } from "@/components/rpg/translation";
import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { ArcadeIcon, type ArcadeIconName } from "@/components/rpg/ArcadeIcon";
import type { MessageKey } from "@/messages/catalog";
import { isDemoMode } from "@/lib/data";
import { connectMetadata } from "./unavailable";
import { SharingStatus } from "./SharingStatus";

export const metadata: Metadata = connectMetadata(isDemoMode(), {
  title: "Connect (Local demo) · Opportunity Compass",
  description:
    "A local demo of how opportunities could be posted and how students could choose what to share. The publishers are fictional samples and no one is contacted.",
});

const tools: { href: string; icon: ArcadeIconName; title: MessageKey; description: MessageKey }[] = [
  { href: "/connect/create", icon: "file", title: "connect.name.quest_creator", description: "connect.home.creator_desc" },
  { href: "/connect/talent", icon: "people", title: "connect.name.talent_board", description: "connect.home.talent_desc" },
];

export default function ConnectPage() {
  if (!isDemoMode()) return null;
  return (
    <div className="arcade-screen arcade-ground rpg-stack connect-workspace">
      <ArcadeHeading icon="people" title={<T id="connect.home.title" />} description={<T id="connect.home.intro" />}
        badge={<span className="rpg-tag arcade-context-badge"><T id="arcade.connect.demo" /></span>} />
      <ul className="rpg-stack connect-tool-list">
        {tools.map(({ href, icon, title, description }) => <li key={href}>
          <Link className="rpg-card connect-tool-card" href={href}>
            <ArcadeIcon name={icon} />
            <div><h2><T id={title} /></h2><p><T id={description} /></p></div>
            <ArcadeIcon name="arrow" />
          </Link>
        </li>)}
      </ul>
      <SharingStatus />
    </div>
  );
}
