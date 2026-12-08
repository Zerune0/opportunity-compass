/**
 * Shortening map node labels so they fit inside their box (SVG <text> does not wrap or clip by itself).
 *
 * `fitText` keeps whole characters (code points) and adds "…" when the text is too wide. The width comes from
 * `measure`; in the browser that is a canvas measurement with the real font, elsewhere `estimateTextWidth`, which
 * counts CJK and other full-width characters as one em and everything else as a generous 0.62 em, so Chinese titles
 * are cut much earlier than Latin ones instead of running out of the viewBox.
 */

const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦\u{20000}-\u{3fffd}]/u;

export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const char of text) width += WIDE.test(char) ? fontSize : fontSize * 0.62;
  return width;
}

export function fitText(text: string, maxWidth: number, measure: (value: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  // The longest prefix that still fits together with the ellipsis.
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(`${chars.slice(0, mid).join("").trimEnd()}…`) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return `${chars.slice(0, low).join("").trimEnd()}…`;
}

let canvas: HTMLCanvasElement | null = null;
const widthCache = new Map<string, Map<string, number>>();

/**
 * Width measurers for several font sizes of the map's body font (canvas in the browser; the estimate when canvas
 * text measuring is unavailable). One getComputedStyle call per map render.
 * Widths are cached per font only once the page's web fonts have loaded (document.fonts.status "loaded"): until then
 * the canvas may measure a fallback font, so those widths are used for this render only and the map renders again
 * when the fonts are ready (see AdventureMap).
 */
export function textMeasurers(fontSizes: readonly number[], weight = 700): ((value: string) => number)[] {
  const context = typeof document === "undefined" ? null : (canvas ??= document.createElement("canvas")).getContext?.("2d");
  if (!context || typeof context.measureText !== "function") return fontSizes.map((size) => (value: string) => estimateTextWidth(value, size));
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-body").trim() || "sans-serif";
  const cacheable = !document.fonts || document.fonts.status === "loaded";
  return fontSizes.map((size) => {
    const font = `${weight} ${size}px ${family}`;
    const widths = cacheable ? (widthCache.get(font) ?? widthCache.set(font, new Map()).get(font)!) : new Map<string, number>();
    return (value: string) => {
      let width = widths.get(value);
      if (width === undefined) {
        context.font = font;
        // Never trust a measurement narrower than 90% of the estimate (a fallback font may still be in use).
        width = Math.max(context.measureText(value).width, estimateTextWidth(value, size) * 0.9);
        widths.set(value, width);
      }
      return width;
    };
  });
}

/** Resolves once the page's web fonts have loaded (immediately where the Font Loading API is missing). */
export function fontsReady(): Promise<unknown> {
  return typeof document !== "undefined" && document.fonts ? document.fonts.ready : Promise.resolve();
}
