import type { Metadata } from "next";
import { isDemoMode } from "@/lib/data";
import { connectMetadata } from "../unavailable";
import { samplePublishers } from "@/lib/connect/publishers";
import { TalentBoard } from "./TalentBoard";

export const metadata: Metadata = connectMetadata(isDemoMode(), {
  title: "Talent Board (Local demo) · Opportunity Compass",
  description:
    "Choose what a fictional sample publisher could see about your profile. Sharing is off by default and can be turned off at any time. Nothing leaves this browser.",
});

/** Server component：在服务器端读取并校验示例发布者，作为 props 交给客户端组件（邀请只能以它们的名义发出）。 */
export default function TalentBoardPage() {
  // Production mode: the layout shows "Connect is not available yet"; no sample publisher reaches the page.
  if (!isDemoMode()) return null;
  return <TalentBoard publishers={samplePublishers()} />;
}
