import type { Metadata } from "next";
import Link from "next/link";
import { T } from "@/components/rpg/translation";

/**
 * Production mode (NEXT_PUBLIC_DEMO_MODE=0, lib/data.ts isDemoMode): Connect is only a local sample demo, so it is
 * not offered. app/connect/layout.tsx shows this notice instead of the demo, every Connect page renders nothing, and
 * their metadata uses CONNECT_UNAVAILABLE_METADATA (connectMetadata). The top navigation leaves Connect out.
 * The notice is translated (connect.unavailable.*, <T> client leaves); the metadata title stays English like the
 * other pages' metadata.
 */
export const CONNECT_UNAVAILABLE_METADATA: Metadata = {
  title: "Connect is not available yet · Opportunity Compass",
  description: "Connect is not available yet. Find opportunities on the Quest Board.",
};

/** The page's own metadata in demo mode, the "not available" metadata otherwise. */
export function connectMetadata(demo: boolean, metadata: Metadata): Metadata {
  return demo ? metadata : CONNECT_UNAVAILABLE_METADATA;
}

export function ConnectUnavailable() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">
        <T id="connect.unavailable.heading" />
      </h1>
      <p>
        <Link href="/quests" className="inline-flex min-h-11 items-center underline">
          <T id="connect.unavailable.quest_board" />
        </Link>
      </p>
    </div>
  );
}
