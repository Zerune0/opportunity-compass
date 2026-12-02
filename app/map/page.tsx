import type { Metadata } from "next";
import { findCatalogOpportunity } from "@/lib/data";
import { AdventureMap } from "./AdventureMap";
import { DocumentTitle } from "@/components/rpg/site-language";

type Props = { searchParams: Promise<{ opp?: string | string[] }> };

async function opportunityFor(searchParams: Props["searchParams"]) {
  const { opp } = await searchParams;
  return findCatalogOpportunity(typeof opp === "string" ? opp : null) ?? undefined;
}

/** The tab names the opportunity on the map (the page translates it after load when another language is chosen). */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const opportunity = await opportunityFor(searchParams);
  return { title: opportunity ? `Map: ${opportunity.title} – Opportunity Compass` : "Adventure Map · Opportunity Compass" };
}

export default async function MapPage({ searchParams }: Props) {
  const opportunity = await opportunityFor(searchParams);
  // With an opportunity, AdventureMap sets the tab title itself (it names the opportunity).
  return <>{!opportunity && <DocumentTitle id="site.title.map" />}<AdventureMap opportunity={opportunity} /></>;
}
