"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "./translation";
import type { MessageKey } from "@/messages/catalog";

/**
 * A small circled "i" button that shows a short explanation next to it.
 *
 * - Click, tap, Enter or Space toggles the panel (never hover-only). The button has its own accessible name
 *   (`label`, already translated, e.g. "About evidence statuses"), aria-expanded and aria-controls.
 * - Escape closes it and returns focus to the button; a click or tap outside closes it.
 * - The panel is plain content (no focus trap). It opens below the button and is kept inside the viewport width
 *   (moved left when it would run off the right edge), so it does not cover the field the student is editing.
 * - The panel is always in the markup: hidden on screen while closed, printed in full.
 * - Everything is spans so it can sit inside a paragraph, heading, label or table header.
 */
export function InfoTip({ label, labelId, children, className }: {
  /** Accessible name of the button, already translated ("About …"). */
  label?: string;
  /** Or the message key of that name (for server components, which have no translator). */
  labelId?: MessageKey;
  children: ReactNode;
  className?: string;
}) {
  const { t, locale } = useTranslation();
  const name = label ?? (labelId ? t(labelId) : "");
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const active = document.activeElement;
      setOpen(false);
      // Return focus to the button unless the student has moved on to something else.
      if (!active || active === document.body || wrapRef.current?.contains(active)) {
        // In a modal, Escape dismisses this tip first and leaves the form open.
        if (wrapRef.current?.closest("dialog[open]")) event.preventDefault();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Keep the open panel inside the viewport: shift it left by however much it would overflow on the right.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    panel.style.translate = "";
    const rect = panel.getBoundingClientRect();
    const margin = 8;
    const overflow = rect.right - (document.documentElement.clientWidth - margin);
    const shift = overflow > 0 ? Math.min(overflow, rect.left - margin) : 0;
    if (shift > 0) panel.style.translate = `${-shift}px 0`;
  }, [open]);

  return (
    <span ref={wrapRef} className={`info-tip${className ? ` ${className}` : ""}`} lang={locale}>
      <button
        ref={buttonRef}
        type="button"
        className="info-tip__button"
        aria-label={name}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">i</span>
      </button>
      <span ref={panelRef} id={panelId} className="info-tip__panel" data-open={open ? "true" : "false"}>
        {children}
      </span>
    </span>
  );
}

/**
 * Longer, multi-paragraph explanations: a native disclosure ("How this works"). Use InfoTip for short definitions.
 */
export function MoreInfo({ summary, children, className }: { summary: string; children: ReactNode; className?: string }) {
  return (
    <details className={`more-info${className ? ` ${className}` : ""}`}>
      <summary>{summary}</summary>
      <div className="more-info__body">{children}</div>
    </details>
  );
}
