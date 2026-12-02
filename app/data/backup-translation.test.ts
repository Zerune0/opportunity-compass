import { describe, expect, it } from "vitest";
import { backupText } from "@/messages/backup";

describe("backup diagnostics", () => {
  it("translates known errors and keeps version numbers", () => {
    const error = "This backup was made by a newer version of Opportunity Compass (format 9). This version can only read format 1.";
    expect(backupText("zh", error)).toContain("格式 9");
    expect(backupText("es", error)).toContain("formato 1");
    expect(backupText("en", error)).toBe(error);
  });

  it("translates section warnings while preserving counts and unknown section names", () => {
    expect(backupText("zh", "Journal entries: 2 invalid items were skipped.")).toContain("2 个无效项目");
    expect(backupText("es", "Ignored an unknown section \"school_private_id\".")).toContain("school_private_id");
    expect(backupText("en", "Saved opportunities: 1 duplicate item was skipped.")).toBe("Saved opportunities: 1 duplicate item was skipped.");
    expect(backupText("en", "1 organizer grant was marked as Sample: this app only has simulated support.")).toContain("1 organizer grant was");
    expect(backupText("en", "Journal entries: 1 official link was not an http(s) link and was removed.")).toContain("1 official link was");
  });

  it("does not rewrite an unrecognized diagnostic", () => {
    expect(backupText("es", "Unexpected message: keep this value")).toBe("Unexpected message: keep this value");
  });
});
