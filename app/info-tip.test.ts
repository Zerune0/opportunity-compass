/**
 * InfoTip / MoreInfo markup (components/rpg/InfoTip.tsx), server-rendered: a real button with its own name,
 * aria-expanded and aria-controls pointing at the panel; the panel is in the markup (closed on screen, printable).
 * Keyboard, touch, Escape and click-outside behaviour is checked in e2e/info-tip.spec.ts.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InfoTip, MoreInfo } from "@/components/rpg/InfoTip";
import { dictionaries } from "@/messages/catalog";

describe("InfoTip", () => {
  it("renders a named toggle button that controls a closed panel holding the explanation", () => {
    const html = renderToStaticMarkup(createElement(InfoTip, { label: "About evidence statuses", children: "Self-reported: you say so." }));
    const button = /<button type="button" class="info-tip__button" aria-label="About evidence statuses" aria-expanded="false" aria-controls="([^"]+)">/.exec(html);
    expect(button).not.toBeNull();
    expect(html).toContain(`<span id="${button![1]}" class="info-tip__panel" data-open="false">Self-reported: you say so.</span>`);
    // The visible glyph is decorative; the name comes from aria-label.
    expect(html).toContain('<span aria-hidden="true">i</span>');
    // Only spans, so it can sit inside a paragraph, a heading or a legend.
    expect(html).not.toMatch(/<(div|p|section)\b/);
  });

  it("can take its name from a message key (server components)", () => {
    const html = renderToStaticMarkup(createElement(InfoTip, { labelId: "home.boundaries.tip", children: "x" }));
    expect(html).toContain(`aria-label="${dictionaries.en["home.boundaries.tip"]}"`);
  });

  it("MoreInfo is a native disclosure with the given summary", () => {
    const html = renderToStaticMarkup(createElement(MoreInfo, { summary: "How to read this table", children: "Body" }));
    expect(html).toBe('<details class="more-info"><summary>How to read this table</summary><div class="more-info__body">Body</div></details>');
  });
});
