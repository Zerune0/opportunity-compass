"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { ArcadeIcon, type ArcadeIconName } from "./ArcadeIcon";

export type TabItem = { id: string; label: string; badge?: string; icon?: ArcadeIconName; caption?: string; content: ReactNode };

/** The tab named in ?<param>= when it exists, otherwise the first tab. */
export function tabFromSearch(search: string, ids: readonly string[], param = "tab"): string {
  const value = new URLSearchParams(search).get(param);
  return value && ids.includes(value) ? value : ids[0];
}

/** The tab a key press moves to (WAI tabs pattern: arrows wrap, Home / End jump), or null for other keys. */
export function tabForKey(key: string, ids: readonly string[], active: string): string | null {
  const i = Math.max(0, ids.indexOf(active));
  if (key === "ArrowRight") return ids[(i + 1) % ids.length];
  if (key === "ArrowLeft") return ids[(i - 1 + ids.length) % ids.length];
  if (key === "Home") return ids[0];
  if (key === "End") return ids[ids.length - 1];
  return null;
}

/** The tab whose panel (id `<baseId>-panel-<tab>`) holds the element with this id, or null. Browser only. */
function tabHolding(targetId: string, baseId: string, ids: readonly string[]): string | null {
  const target = targetId ? document.getElementById(targetId) : null;
  const panel = target?.closest<HTMLElement>('[role="tabpanel"]');
  const prefix = `${baseId}-panel-`;
  if (!panel || !panel.id.startsWith(prefix)) return null;
  const id = panel.id.slice(prefix.length);
  return ids.includes(id) ? id : null;
}

/** The page URL with ?<param>= set to the tab, or removed for the first (default) tab. */
export function urlForTab(href: string, ids: readonly string[], id: string, param = "tab"): string {
  const url = new URL(href);
  if (id === ids[0]) url.searchParams.delete(param);
  else url.searchParams.set(param, id);
  return url.toString();
}

/**
 * The page URL after an in-page link (#target) opened another tab: ?<param>= as for a tab click, plus the #target,
 * so a reload opens the same tab and scrolls back to the target.
 */
export function urlForTabLink(href: string, ids: readonly string[], id: string, targetId: string, param = "tab"): string {
  const url = new URL(urlForTab(href, ids, id, param));
  url.hash = targetId ? encodeURIComponent(targetId) : "";
  return url.toString();
}

/**
 * Tabs that show one part of a long page at a time (WAI-ARIA tabs pattern, automatic activation).
 * - The chosen tab is kept in ?<param>= (replaceState, so Back still leaves the page) and read on load;
 *   also when an in-page link opens another tab.
 * - With a badge, the name is one screen-reader-only text "My quests, 2" and the visible label and badge are
 *   aria-hidden. Not an aria-label (the name must keep the visible text, axe label-content-name-mismatch), and not a
 *   separate sr-only ", " between label and badge: that span is out of flow, so browsers put a space before it and
 *   read "My quests , 2". One complete sr-only text does not depend on font size or on how the parts are laid out.
 *   An optional icon is decorative (aria-hidden); an optional caption is a visible subtitle under the label and, with
 *   a badge, is left out of the name so it stays "Learning first, 5 h".
 * - ArrowLeft / ArrowRight / Home / End move between tabs.
 * - `keepAll` (default): every panel stays rendered; inactive ones are hidden on screen and printed.
 *   With keepAll false, only the active panel has content (for panels that must not exist twice, such as ids).
 * Styles: the `.quest-tabs` classes in app/globals.css.
 */
export function Tabs({ tabs, label, param = "tab", keepAll = true, onChange, className = "" }: {
  tabs: TabItem[];
  /** Accessible name of the tab list. */
  label: string;
  param?: string;
  keepAll?: boolean;
  onChange?: (id: string) => void;
  className?: string;
}) {
  const ids = tabs.map((t) => t.id);
  const [chosen, setChosen] = useState(ids[0]);
  const active = ids.includes(chosen) ? chosen : ids[0];
  const baseId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });
  const idsKey = ids.join("\n");

  useEffect(() => {
    // The URL is only readable in the browser, after mount. A #fragment inside a panel wins over ?tab=.
    const timer = window.setTimeout(() => {
      const tabIds = idsKey.split("\n");
      const fromUrl = tabHolding(decodeURIComponent(window.location.hash.slice(1)), baseId, tabIds)
        ?? tabFromSearch(window.location.search, tabIds, param);
      setChosen(fromUrl);
      onChangeRef.current?.(fromUrl);
    });
    return () => window.clearTimeout(timer);
  }, [idsKey, param, baseId]);

  useEffect(() => {
    // An in-page link to something in a hidden panel (for example the view toggle's "Go to My quests") opens that
    // panel first, then scrolls to the target.
    function onClick(event: MouseEvent) {
      const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
      const targetId = link ? decodeURIComponent(link.getAttribute("href")!.slice(1)) : "";
      const id = tabHolding(targetId, baseId, idsKey.split("\n"));
      const panel = id ? document.getElementById(`${baseId}-panel-${id}`) : null;
      if (!id || !panel || !panel.classList.contains("hidden")) return;
      event.preventDefault();
      setChosen(id);
      onChangeRef.current?.(id);
      window.history.replaceState(window.history.state, "", urlForTabLink(window.location.href, idsKey.split("\n"), id, targetId, param));
      window.setTimeout(() => document.getElementById(targetId)?.scrollIntoView({ block: "start" }));
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [baseId, idsKey, param]);

  const choose = (id: string, focus = false) => {
    setChosen(id);
    onChange?.(id);
    window.history.replaceState(window.history.state, "", urlForTab(window.location.href, ids, id, param));
    if (focus) listRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${CSS.escape(id)}"]`)?.focus();
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = tabForKey(event.key, ids, active);
    if (!next) return;
    event.preventDefault();
    choose(next, true);
  };

  const panelClass = "quest-tabs__panel rpg-stack rpg-stack--loose";
  return (
    <div className={`quest-tabs ${className}`}>
      <div ref={listRef} role="tablist" aria-label={label} className="quest-tabs__list print:hidden" onKeyDown={onKey}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            data-tab={t.id}
            id={`${baseId}-tab-${t.id}`}
            aria-selected={active === t.id}
            aria-controls={`${baseId}-panel-${t.id}`}
            tabIndex={active === t.id ? 0 : -1}
            onClick={() => choose(t.id)}
          >
            {t.icon && <ArcadeIcon name={t.icon} />}
            {t.badge ? <>
              <span aria-hidden="true">{t.caption ? <span className="arcade-tab-copy">{t.label}<small>{t.caption}</small></span> : t.label}</span>
              <span aria-hidden="true" className="quest-tabs__badge">{t.badge}</span>
              <span className="sr-only">{`${t.label}, ${t.badge}`}</span>
            </> : t.caption ? <span className="arcade-tab-copy">{t.label}<small>{t.caption}</small></span> : t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => {
        const isActive = active === t.id;
        return (
          <div
            key={t.id}
            role="tabpanel"
            id={`${baseId}-panel-${t.id}`}
            aria-labelledby={`${baseId}-tab-${t.id}`}
            tabIndex={0}
            hidden={!keepAll && !isActive ? true : undefined}
            className={isActive ? panelClass : keepAll ? `${panelClass} hidden print:block` : panelClass}
          >
            {isActive || keepAll ? t.content : null}
          </div>
        );
      })}
    </div>
  );
}
