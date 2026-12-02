import type { Metadata } from "next";
import { YourData } from "./YourData";
import { DocumentTitle } from "@/components/rpg/site-language";

export const metadata: Metadata = {
  title: "Your data · Opportunity Compass",
};

export default function DataPage() {
  return <><DocumentTitle id="site.title.data" /><YourData /></>;
}
