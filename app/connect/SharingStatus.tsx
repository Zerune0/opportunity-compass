"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
        {sharing !== undefined && <Link href="/connect/talent#share-heading" role="switch" aria-checked={sharing}
          aria-label={t("arcade.connect.toggle")} aria-describedby="connect-sharing-help" className="connect-switch"
          onClick={event => {
            if (!sharing || !readSharing()) return;
            event.preventDefault();
            stopSharing();
          }}
          onKeyDown={event => {
            if (event.key !== " ") return;
            event.preventDefault();
            event.currentTarget.click();
          }}><span aria-hidden="true" /></Link>}
      </div>
      <Link href="/connect/talent#share-heading" className="connect-settings-link">{t("connect.talent.share_heading")} <ArcadeIcon name="arrow" /></Link>
      {result && <p role="status">{t(result === "failed" ? "connect.talent.stop_failed" : "connect.talent.stop_done")}</p>}
    </section>
  );
}
