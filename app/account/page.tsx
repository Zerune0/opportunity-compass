import type { Metadata } from "next";
import { AccountPage } from "./AccountPage";
import { DocumentTitle } from "@/components/rpg/site-language";

export const metadata: Metadata = {
  title: "Account · Opportunity Compass",
};

export default function Account() {
  return <><DocumentTitle id="site.title.account" /><AccountPage /></>;
}
