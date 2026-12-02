import type { Metadata } from "next";
import { isDemoMode } from "@/lib/data";
import { connectMetadata } from "../unavailable";
import { samplePublishers } from "@/lib/connect/publishers";
import { QuestCreator } from "./QuestCreator";

export const metadata: Metadata = connectMetadata(isDemoMode(), {
  title: "Quest Creator (Local demo) · Opportunity Compass",
  description:
    "Post a quest as a fictional sample publisher. It is saved only in this browser. On the Quest Board and Quest Details it is labelled Sample and User-posted.",
});

/** Server component：在服务器端读取并校验示例发布者，作为 props 交给客户端表单（发布者只能从中选择）。 */
export default function QuestCreatorPage() {
  // Production mode: the layout shows "Connect is not available yet"; no sample publisher reaches the page.
  if (!isDemoMode()) return null;
  return <QuestCreator publishers={samplePublishers()} />;
}
