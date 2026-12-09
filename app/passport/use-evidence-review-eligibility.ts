"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/auth/supabase";
import type { ReviewEligibility } from "./EvidenceReviewPanel";

/** Preview gate only. The future submit RPC must enforce adult age itself. */
export function useEvidenceReviewEligibility(): ReviewEligibility {
  const [eligibility, setEligibility] = useState<ReviewEligibility>("checking");
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) {
      const timer = window.setTimeout(() => setEligibility("unavailable"));
      return () => window.clearTimeout(timer);
    }
    let active = true;
    let serial = 0;
    async function read() {
      const current = ++serial;
      const { data: sessionData, error: sessionError } = await sb!.auth.getSession();
      if (!active || current !== serial) return;
      if (sessionError) { setEligibility("unavailable"); return; }
      const userId = sessionData.session?.user.id;
      if (!userId) { setEligibility("signed_out"); return; }
      const { data, error } = await sb!.from("accounts").select("age_band").eq("id", userId).maybeSingle();
      if (!active || current !== serial) return;
      setEligibility(error || !data ? "unavailable" : data.age_band === "18_plus" ? "adult" : "minor");
    }
    const timer = window.setTimeout(() => void read());
    const { data: listener } = sb.auth.onAuthStateChange(() => {
      setEligibility("checking");
      window.setTimeout(() => void read());
    });
    return () => { active = false; ++serial; window.clearTimeout(timer); listener.subscription.unsubscribe(); };
  }, []);
  return eligibility;
}
