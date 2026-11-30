"use client";

import { useEffect } from "react";
import { startMonitoring } from "@/lib/monitoring/client";

/** Starts error monitoring after the page loads (only when it is configured; see lib/monitoring/client.ts). */
export function MonitoringStart() {
  useEffect(() => {
    void startMonitoring();
  }, []);
  return null;
}
