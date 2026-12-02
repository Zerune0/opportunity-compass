import type { Metadata } from "next";
import { Passport } from "./Passport";
import { DocumentTitle } from "@/components/rpg/site-language";

export const metadata: Metadata = { title: "Skill Passport · Opportunity Compass" };

export default async function PassportPage({
  searchParams,
}: {
  searchParams: Promise<{ opp?: string | string[] }>;
}) {
  const { opp } = await searchParams;
  return <><DocumentTitle id="site.title.passport" /><Passport opportunityId={typeof opp === "string" ? opp : undefined} /></>;
}
