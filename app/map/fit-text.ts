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
const measurers = new Map<string, (value: string) => number>();

/**
 * A width measurer for this font (canvas in the browser; the estimate when canvas text measuring is unavailable).
 * Measurers and their results are cached per font, so re-rendering the map does not measure every label again.
 */
export function textMeasurer(fontSize: number, weight = 700): (value: string) => number {
  const context = typeof document === "undefined" ? null : (canvas ??= document.createElement("canvas")).getContext?.("2d");
  if (!context || typeof context.measureText !== "function") return (value) => estimateTextWidth(value, fontSize);
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-body").trim() || "sans-serif";
  const font = `${weight} ${fontSize}px ${family}`;
  const cached = measurers.get(font);
  if (cached) return cached;
  const widths = new Map<string, number>();
  const measure = (value: string) => {
    let width = widths.get(value);
    if (width === undefined) {
      context.font = font;
      // Never trust a measurement narrower than 90% of the estimate (a fallback font may still be loading).
      width = Math.max(context.measureText(value).width, estimateTextWidth(value, fontSize) * 0.9);
      widths.set(value, width);
    }
    return width;
  };
  measurers.set(font, measure);
  return measure;
}
