import { test } from "node:test";
import assert from "node:assert/strict";
import { auditCatalog, auditLinks, calendarDay, checkOfficialLink } from "./audit.mjs";

const item = (id, deadline, verified_on = "2026-10-31") => ({ id, title: id, deadline, verified_on, official_url: `https://example.com/${id}` });
test("30-day deadline and verification boundaries are independent", () => {
    const report = auditCatalog([item("past", "2026-11-29"), item("today", "2026-11-30"), item("day30", "2026-12-30"), item("day31", "2026-12-31"), item("unknown", null), item("stale", null, "2026-10-30")], "2026-11-30");
    assert.deepEqual(report.closing_within_30_days.map(row => row.id), ["today", "day30"]);
    assert.deepEqual(report.verification_review.map(row => row.id), ["stale"]);
});
test("invalid, future dates and sample records never create false verified signals", () => {
    assert.equal(calendarDay("2027-02-30"), null);
    assert.equal(calendarDay("2028-02-29") + 1, calendarDay("2028-03-01"));
    assert.throws(() => auditCatalog([], "2026-11-31"));
    const report = auditCatalog([{ ...item("sample", "2026-12-01", ""), is_sample: true }, { ...item("local", "2026-12-01", ""), source_tier: "user_posted" }, item("invalid", "2027-02-30", ""), item("future", null, "2026-12-01")], "2026-11-30");
    assert.deepEqual(report.closing_within_30_days, []);
    assert.deepEqual(report.verification_review.map(row => row.id), ["invalid", "future"]);
});
test("404/410 require human review; 403/429/500 are inconclusive", async () => {
    for (const code of [404, 410, 403, 429, 500]) {
        const result = await checkOfficialLink("https://example.com", async () => new Response(null, { status: code }));
        assert.equal(result.status, [404, 410].includes(code) ? "http_missing" : "unverified");
        assert.equal(result.http_status, code);
    }
});
test("network and invalid URL failures stay unverified; success means HTTP only", async () => {
    const fail = async () => { throw new Error("timeout"); };
    assert.equal((await checkOfficialLink("https://example.com", fail)).status, "unverified");
    assert.equal((await checkOfficialLink("javascript:alert(1)", fail)).status, "unverified");
    assert.equal((await checkOfficialLink("not a URL", fail)).status, "unverified");
    assert.equal((await checkOfficialLink("https://example.com", async () => new Response("JS-only page"))).status, "http_ok");
});
test("offline mode makes no requests and excludes demo records", async () => {
    let requests = 0;
    const result = await auditLinks([item("real", null), { ...item("sample", null), is_sample: true }], false, async () => { requests++; return new Response(); });
    assert.equal(requests, 0);
    assert.deepEqual(result.map(row => [row.id, row.status]), [["real", "not_checked"]]);
});
test("successful requests are omitted and concurrency stays bounded", async () => {
    let active = 0, max = 0;
    const result = await auditLinks(Array.from({ length: 9 }, (_, index) => item(String(index), null)), true, async url => {
        active++; max = Math.max(max, active);
        await Promise.resolve(); active--;
        return new Response(null, { status: url.endsWith("/4") ? 404 : 200 });
    });
    assert.ok(max <= 4);
    assert.deepEqual(result.map(row => row.id), ["4"]);
});
