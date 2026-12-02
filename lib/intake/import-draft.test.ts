import { describe, expect, it } from "vitest";
import { confirmField, createDraft, editField, exportDraft, INTAKE_FIELDS } from "./draft";
import { importAiDraft } from "./import-draft";

describe("offline AI-assisted intake", () => {
  it("resets forged confirmation and human review metadata, retaining evidence and unknowns", () => {
    const draft = createDraft("https://example.org/research");
    draft.drafted_by = "ai";
    draft.verified_by = "Claimed reviewer";
    draft.verified_on = "2026-12-01";
    for (const field of Object.values(draft.fields)) {
      field.state = "confirmed";
      field.source_text = "Source wording";
    }
    const imported = importAiDraft(JSON.stringify({ schema_version: 1, draft }));
    expect(imported.drafted_by).toBe("ai");
    expect(imported.verified_by).toBeNull();
    expect(imported.verified_on).toBeNull();
    expect(Object.values(imported.fields).every(field => field.state === "draft")).toBe(true);
    expect(imported.fields["cost.fee_usd"].value).toBeNull();
    expect(imported.fields.title.source_text).toBe("Source wording");
    expect(exportDraft(imported, [], "2026-12-01").json).toBeNull();
  });
  it("fills omitted fields with unconfirmed defaults", () => {
    const imported = importAiDraft(JSON.stringify({ schema_version: 1,
      draft: { drafted_by: "ai", official_url: "https://example.org", fields: {
        title: { value: "Research", source_text: "Research" },
      } } }));
    expect(imported.fields.title.value).toBe("Research");
    expect(imported.fields["time_commitment.hours_per_week"].value).toBeNull();
    expect(Object.keys(imported.fields)).toHaveLength(27);
  });
  it.each(["{", "null", "[]", '{"schema_version":2,"draft":{}}',
    '{"schema_version":1,"draft":{"drafted_by":"manual","official_url":"https://example.org","fields":{}}}',
    '{"schema_version":1,"draft":{"drafted_by":"ai","official_url":"javascript:alert(1)","fields":{}}}',
    '{"schema_version":1,"draft":{"drafted_by":"ai","official_url":"https://example.org","fields":{"__proto__":{"value":true}}}}',
    '{"schema_version":1,"draft":{"drafted_by":"ai","official_url":"https://example.org","fields":{"title":{"value":"x","source_text":{}}}}}',
  ])("rejects malformed or unsafe input without importing it: %s", value => {
    expect(() => importAiDraft(value)).toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it("bounds pasted input", () => expect(() => importAiDraft(" ".repeat(100_001))).toThrow(/100,000/));
  it("blocks an imported draft at 26 confirmations, then exports reviewed unknowns and retains AI origin", () => {
    const source = createDraft("https://example.org/research");
    source.drafted_by = "ai";
    const values: Record<string, unknown> = {
      id: "reviewed-fixture", title: "Reviewed fixture", organizer: "Fixture organizer",
      category: "research", fields: ["biology"], summary: "Test fixture only",
    };
    let draft = importAiDraft(JSON.stringify({ schema_version: 1, draft: source }));
    for (const [path] of INTAKE_FIELDS) {
      draft = editField(draft, path, values[path] ?? draft.fields[path].value, "Fixture source review");
      if (path !== "cost.fee_usd") draft = confirmField(draft, path, true);
    }
    draft = { ...draft, verified_by: "Fixture reviewer", verified_on: "2026-12-01" };
    const blocked = exportDraft(draft, [], "2026-12-01");
    expect(blocked.json).toBeNull();
    expect(blocked.errors).toContain("cost.fee_usd: confirm against the official page");
    draft = confirmField(draft, "cost.fee_usd", true);
    const exported = exportDraft(draft, [], "2026-12-01");
    expect(exported.errors).toEqual([]);
    expect(JSON.parse(exported.json!).cost.fee_usd).toBeNull();
    expect(JSON.parse(exported.json!).time_commitment.hours_per_week).toBeNull();
    expect(JSON.parse(exported.record!).draft.drafted_by).toBe("ai");
    expect(exportDraft(draft, ["reviewed-fixture"], "2026-12-01").json).toBeNull();
  });
});
