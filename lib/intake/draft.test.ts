import { describe, it, expect } from "vitest";
import { createDraft, editField, confirmField, changeOfficialUrl, exportDraft } from "./draft";
import type { IntakeDraft } from "../types";

function ready(): IntakeDraft {
  const draft = createDraft("https://official.test/program");
  const values: Record<string, unknown> = {id:"verified-program",title:"Verified program",organizer:"Organizer",category:"research",fields:["biology"],summary:"An opportunity"};
  for (const [key,field] of Object.entries(draft.fields)) {
    draft.fields[key] = { value: values[key] ?? field.value, source_text: "Official wording", state: "confirmed" };
  }
  return { ...draft, verified_by: "Test reviewer", verified_on: "2026-11-30" };
}
describe("manual intake export boundary", () => {
  it("does not equate an unverified empty device list with no equipment required", () => {
    const draft = ready();
    draft.fields.required_devices.source_text = null;
    expect(exportDraft(draft, [], "2026-11-30").json).toBeNull();
    expect(confirmField(editField(draft,"required_devices",[],null),"required_devices",true).fields.required_devices.state).toBe("draft");
  });
  it("does not let an empty requirements or preparation list through without official wording (empty requirements would read as 'eligible')", () => {
    for (const path of ["requirements", "preparation"] as const) {
      const draft = ready();
      draft.fields[path] = { value: [], source_text: null, state: "confirmed" };
      expect(exportDraft(draft, [], "2026-11-30").json, path).toBeNull();
      expect(confirmField(editField(draft, path, [], null), path, true).fields[path].state, path).toBe("draft");
      expect(confirmField(editField(draft, path, [], "No eligibility limits are listed on the official page"), path, true).fields[path].state, path).toBe("confirmed");
    }
  });
  it("blocks untouched drafts and missing required field states", () => {
    expect(exportDraft(createDraft(), [], "2026-11-30").json).toBeNull();
    const draft = ready(); delete draft.fields.title;
    expect(exportDraft(draft, [], "2026-11-30").json).toBeNull();
  });
  it("exports nulls without claiming unknown facts are free", () => {
    const result = exportDraft(ready(), [], "2026-11-30");
    expect(result.errors).toEqual([]);
    expect(JSON.parse(result.json!).cost.fee_usd).toBeNull();
    expect(JSON.parse(result.json!).location.format).toBe("unknown");
    expect(JSON.parse(result.record!).draft.drafted_by).toBe("manual");
  });
  it("revokes confirmation after value or source edits", () => {
    const draft = ready();
    const changed = editField(draft,"title","Changed","Evidence");
    expect(changed.fields.title.state).toBe("draft");
    expect(exportDraft(changed, [], "2026-11-30").json).toBeNull();
    expect(draft.fields.title.value).toBe("Verified program");
  });
  it("revokes all confirmations when the official URL changes", () => {
    const changed = changeOfficialUrl(ready(),"https://other.test");
    expect(Object.values(changed.fields).every(field => field.state === "draft")).toBe(true);
  });
  it("does not confirm known facts without evidence", () => {
    let draft = editField(ready(),"title","Title",null);
    draft = confirmField(draft,"title",true);
    expect(draft.fields.title.state).toBe("draft");
  });
  it("rejects duplicate IDs, bad dates and future reviews", () => {
    expect(exportDraft(ready(), ["verified-program"], "2026-11-30").json).toBeNull();
    expect(exportDraft({...ready(),verified_on:"2026-12-01"}, [], "2026-11-30").json).toBeNull();
    expect(exportDraft({...ready(),verified_on:"not-a-date"}, [], "2026-11-30").json).toBeNull();
  });
  it("requires official excerpts for mandatory preparation", () => {
    const draft = ready();
    draft.fields.preparation.value = [{id:"essay",title:"Essay",estimated_hours:1,estimated_cost_usd:0,depends_on:[],required_for_application:true,source_text:"Team suggestion"}];
    expect(exportDraft(draft, [], "2026-11-30").json).toBeNull();
    (draft.fields.preparation.value as {source_text:string}[])[0].source_text = 'Official excerpt: "Submit an essay" Team time estimate';
    expect(exportDraft(draft, [], "2026-11-30").errors).toEqual([]);
  });
  it("keeps AI draft origin distinct and blocks AI unconfirmed fields", () => {
    const draft = {...ready(),drafted_by:"ai" as const};
    draft.fields.title.state = "draft";
    expect(exportDraft(draft, [], "2026-11-30").json).toBeNull();
    draft.fields.title.state = "confirmed";
    expect(JSON.parse(exportDraft(draft, [], "2026-11-30").record!).draft.drafted_by).toBe("ai");
  });
  it("rejects unsupported keys rather than writing arbitrary object paths", () => {
    const draft = ready();
    draft.fields["__proto__.polluted"] = {value:true,state:"confirmed",source_text:"x"};
    expect(exportDraft(draft, [], "2026-11-30").json).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
