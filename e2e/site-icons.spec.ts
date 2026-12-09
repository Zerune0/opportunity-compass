import { expect, test } from "@playwright/test";

/** Site icons (manifest, favicon, Apple touch icon) load and have the sizes they declare. */
test("manifest, favicon and Apple touch icons load at their declared sizes", async ({ page }) => {
  await page.goto("/");
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(manifestHref).toBeTruthy();
  const manifest = await (await page.request.get(manifestHref!)).json() as {
    icons: { src: string; sizes: string; purpose?: string }[]; background_color: string; theme_color: string;
  };
  // Manifest colours match the page's theme colour (the --color-paper token), which the opaque icons use too.
  const themeColor = await page.locator('meta[name="theme-color"]').getAttribute("content");
  expect(themeColor).toBe("#0d0e19");
  expect([manifest.background_color, manifest.theme_color]).toEqual([themeColor, themeColor]);
  expect(manifest.icons.map(icon => icon.purpose ?? "any")).toEqual(["any", "any", "maskable"]);
  // The maskable icon is its own file (logo inside the safe zone), not the "any" icon reused.
  expect(new Set(manifest.icons.map(icon => icon.src)).size).toBe(3);

  const appleHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  expect(appleHref).toBeTruthy();
  const faviconHref = await page.locator('link[rel="icon"][href*="favicon.ico"]').getAttribute("href");
  expect(faviconHref).toBeTruthy();

  const checks = [...manifest.icons.map(icon => ({ src: icon.src, size: Number(icon.sizes.split("x")[0]) })), { src: appleHref!, size: 180 }];
  for (const { src, size } of checks) {
    const response = await page.request.get(src);
    expect(response.status(), src).toBe(200);
    expect(response.headers()["content-type"], src).toContain("image/png");
    const dimensions = await page.evaluate(async (url) => {
      const bitmap = await createImageBitmap(await (await fetch(url)).blob());
      return [bitmap.width, bitmap.height];
    }, src);
    expect(dimensions, src).toEqual([size, size]);
  }

  // favicon.ico holds 16, 32 and 48 pixel images (ICO directory: count at byte 4, then 16-byte entries).
  const ico = await (await page.request.get(faviconHref!)).body();
  const count = ico.readUInt16LE(4);
  const sizes = Array.from({ length: count }, (_, index) => ico[6 + index * 16] || 256).sort((a, b) => a - b);
  expect(sizes).toEqual([16, 32, 48]);
});
