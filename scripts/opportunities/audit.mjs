import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

/** Strict calendar date; no implicit system date or local-time arithmetic. */
export function calendarDay(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value ? null : date.valueOf() / 86400000;
}

export function auditCatalog(catalog, today) {
    const reference = calendarDay(today);
    if (reference === null) throw new Error("Use a valid --today YYYY-MM-DD reference date.");
    const real = catalog.filter(item => !item.is_sample && item.source_tier !== "user_posted");
    const row = item => ({ id: item.id, title: item.title, deadline: item.deadline, verified_on: item.verified_on, official_url: item.official_url });
    return {
        today,
        closing_within_30_days: real.filter(item => {
            const end = calendarDay(item.deadline);
            return end !== null && end >= reference && end - reference <= 30;
        }).map(row).sort((a, b) => a.deadline.localeCompare(b.deadline) || a.id.localeCompare(b.id)),
        verification_review: real.filter(item => {
            const verified = calendarDay(item.verified_on);
            return verified === null || reference - verified > 30 || verified > reference;
        }).map(item => ({ ...row(item), reason: calendarDay(item.verified_on) === null ? "Invalid or missing verification date" : calendarDay(item.verified_on) > reference ? "Future verification date" : "Verification older than 30 days" })),
        official_links_to_review: [],
    };
}

/** HTTP reachability only; never asserts application/task availability or an ended project. */
export async function checkOfficialLink(url, request = fetch) {
    let parsed;
    try { parsed = new URL(url); } catch { return { status: "unverified", reason: "Invalid official URL" }; }
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) return { status: "unverified", reason: "Unsupported official URL" };
    try {
        const response = await request(parsed.href, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(8000) });
        await response.body?.cancel();
        if (response.ok) return { status: "http_ok", http_status: response.status };
        return { status: response.status === 404 || response.status === 410 ? "http_missing" : "unverified", http_status: response.status, reason: response.status === 404 || response.status === 410 ? "HTTP missing; human review required" : "Request blocked or failed; human review required" };
    } catch {
        return { status: "unverified", reason: "Network failure or timeout; human review required" };
    }
}

export async function auditLinks(catalog, enabled, request = fetch) {
    const real = catalog.filter(item => !item.is_sample && item.source_tier !== "user_posted");
    const results = [];
    // Bound concurrent official requests; no crawling or application submission.
    for (let start = 0; start < real.length; start += 4) {
        const batch = await Promise.all(real.slice(start, start + 4).map(async item => ({ id: item.id, title: item.title, official_url: item.official_url, ...(enabled ? await checkOfficialLink(item.official_url, request) : { status: "not_checked", reason: "Run --check-links or open the official page manually" }) })));
        results.push(...batch.filter(result => result.status !== "http_ok"));
    }
    return results;
}

async function main() {
    const args = process.argv.slice(2);
    const dateFlag = args.indexOf("--today");
    const today = dateFlag >= 0 ? args[dateFlag + 1] : "";
    if (calendarDay(today) === null) throw new Error("Usage: node scripts/opportunities/audit.mjs --today YYYY-MM-DD [--check-links]");
    const allowed = new Set(["--today", today, "--check-links"]);
    if (args.some(arg => !allowed.has(arg))) throw new Error("Unknown option. Use --today YYYY-MM-DD [--check-links].");
    const catalog = JSON.parse(await readFile(new URL("../../data/opportunities.json", import.meta.url), "utf8"));
    const report = auditCatalog(catalog, today);
    report.official_links_to_review = await auditLinks(catalog, args.includes("--check-links"));
    console.log(JSON.stringify({ ...report, note: "Automated review signals only. HTTP success does not verify real tasks or open applications; failures do not prove a project ended. No catalog data changed." }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
