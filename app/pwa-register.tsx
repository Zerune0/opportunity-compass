"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "@/components/rpg/translation";
import { loadSavedOpportunityIds } from "@/lib/store";

export function PwaRegister() {
  const { t, locale } = useTranslation();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    if (!("serviceWorker" in navigator)) return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
    const warmSavedDetails = () => {
      void navigator.serviceWorker.ready.then((registration) => {
        registration.active?.postMessage({ type: "PRECACHE_SAVED_QUESTS", ids: loadSavedOpportunityIds() });
      });
    };
    const offlineNavigation = (event: MouseEvent) => {
      if (navigator.onLine || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      // Keep in-page links native: reloading would discard unsaved editor state.
      if (destination.pathname === window.location.pathname && destination.search === window.location.search && destination.hash) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.location.assign(destination.href);
    };
    window.addEventListener("pageshow", warmSavedDetails);
    window.addEventListener("online", warmSavedDetails);
    document.addEventListener("click", offlineNavigation, true);
    void navigator.serviceWorker.register("/sw.js").then(warmSavedDetails).catch(() => {});
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("pageshow", warmSavedDetails);
      window.removeEventListener("online", warmSavedDetails);
      document.removeEventListener("click", offlineNavigation, true);
    };
  }, []);
  return offline ? <p lang={locale} role="status" className="offline-banner">{t("You are offline. Showing previously saved content.")}</p> : null;
}
