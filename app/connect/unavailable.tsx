import type { Metadata } from "next";
import Link from "next/link";

/**
 * Production mode (NEXT_PUBLIC_DEMO_MODE=0, lib/data.ts isDemoMode): Connect is only a local sample demo, so it is
 * not offered. app/connect/layout.tsx shows this notice instead of the demo, every Connect page renders nothing, and
 * their metadata uses CONNECT_UNAVAILABLE_METADATA (connectMetadata). The top navigation leaves Connect out.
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
      <h1 className="text-2xl font-bold">Connect is not available yet</h1>
      <p>
        <Link href="/quests" className="inline-flex min-h-11 items-center underline">
          Go to the Quest Board
        </Link>
      </p>
    </div>
  );
}
