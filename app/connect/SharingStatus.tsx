"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArcadeIcon } from "@/components/rpg/ArcadeIcon";
import { useTranslation } from "@/components/rpg/translation";
import { protectionFor } from "@/lib/connect/protection";
import { sharedProfilePreview } from "@/lib/connect/talent";
import { clearShareSettings, loadProfile, loadShareSettings } from "@/lib/store";
import { localToday } from "./today";

function readSharing() {
  const profile = loadProfile();
  const today = localToday();
  return profile !== null && !sharedProfilePreview(profile, loadShareSettings(profile.id), protectionFor(profile, today)).empty;
}

export function SharingStatus() {
  const { t } = useTranslation();
  const [sharing, setSharing] = useState<boolean>();
  const [result, setResult] = useState<"done" | "failed">();
  // Stop sharing removes the button the user just pressed: focus then moves to the link that replaces it.
  const focusChooseLink = useRef(false);
  const chooseLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (sharing !== false || !focusChooseLink.current) return;
    focusChooseLink.current = false;
    chooseLink.current?.focus();
  }, [sharing]);
  useEffect(() => {
    const refresh = () => setSharing(readSharing());
    const timer = window.setTimeout(refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  function stopSharing() {
    const profile = loadProfile();
    if (!profile) {
      setSharing(false);
      return;
    }
    clearShareSettings(profile.id, localToday());
    const stillSharing = readSharing();
    focusChooseLink.current = !stillSharing;
    setSharing(stillSharing);
    setResult(stillSharing ? "failed" : "done");
  }

  return (
    <section className="rpg-card connect-sharing">
      <h2><ArcadeIcon name="share" />{t("data.row.share_settings")}</h2>
      <div className="connect-sharing__row">
        <div>
          <p><strong>{sharing === undefined ? t("arcade.connect.loading") : t(sharing ? "arcade.connect.enabled" : "arcade.connect.disabled")}</strong></p>
          <p id="connect-sharing-help" className="rpg-small rpg-muted">{t("connect.home.share_desc")}</p>
        </div>
        {/* Off: a plain link to the per-field settings. On: a real button that stops sharing (clearShareSettings). */}
        {sharing === false && <Link ref={chooseLink} href="/connect/talent#share-heading" className="v2-outline-button connect-sharing__action"
          aria-describedby="connect-sharing-help">{t("arcade.connect.choose")} <ArcadeIcon name="arrow" /></Link>}
        {sharing === true && <button type="button" className="rpg-button rpg-button--neutral connect-sharing__action"
          aria-describedby="connect-sharing-help" onClick={stopSharing}>{t("arcade.connect.stop")}</button>}
      </div>
      {sharing && <Link href="/connect/talent#share-heading" className="connect-settings-link">{t("connect.talent.share_heading")} <ArcadeIcon name="arrow" /></Link>}
      {result && <p role="status">{t(result === "failed" ? "connect.talent.stop_failed" : "connect.talent.stop_done")}</p>}
    </section>
  );
}
