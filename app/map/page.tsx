import type { Metadata } from "next";
import { findCatalogOpportunity } from "@/lib/data";
import { AdventureMap } from "./AdventureMap";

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
  return <AdventureMap opportunity={await opportunityFor(searchParams)} />;
}
