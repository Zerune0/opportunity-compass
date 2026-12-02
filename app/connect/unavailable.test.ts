import { describe, expect, it } from "vitest";
import { CONNECT_UNAVAILABLE_METADATA, connectMetadata } from "./unavailable";

describe("Connect in production mode", () => {
  it("keeps each page's own metadata in demo mode and says 'not available yet' otherwise", () => {
    const own = { title: "Connect (Local demo) · Opportunity Compass" };
    expect(connectMetadata(true, own)).toBe(own);
    expect(connectMetadata(false, own)).toBe(CONNECT_UNAVAILABLE_METADATA);
    expect(String(CONNECT_UNAVAILABLE_METADATA.title)).toBe("Connect is not available yet · Opportunity Compass");
    expect(JSON.stringify(CONNECT_UNAVAILABLE_METADATA)).not.toMatch(/demo|sample|publisher/i);
  });
});
