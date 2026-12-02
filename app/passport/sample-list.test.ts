import { describe, expect, it } from "vitest";
import { translate, type Locale, type MessageKey, type MessageValues } from "@/messages/catalog";
import { sampleProfiles } from "@/lib/data";
import { sampleStudentName } from "@/components/rpg/sample-name";
import { sampleSummary } from "./SampleProfiles";

const tFor = (locale: Locale) => (key: MessageKey, values?: MessageValues) => translate(locale, key, values);
const same = (text: string) => text;

describe("compact sample student list", () => {
  it("translates the 'Sample student' prefix but keeps the name; other names stay as typed", () => {
    expect(sampleStudentName("Sample student Maya", tFor("en"))).toBe("Sample student Maya");
    expect(sampleStudentName("Sample student Maya", tFor("zh"))).toBe("示例学生 Maya");
    expect(sampleStudentName("Sample student Maya", tFor("es"))).toBe("Estudiante de ejemplo Maya");
    expect(sampleStudentName("My profile", tFor("zh"))).toBe("My profile");
  });

  it("the one-click map label in Chinese has no English left in it apart from the name", () => {
    const t = tFor("zh");
    expect(t("Load {name} and show the map", { name: sampleStudentName("Sample student Maya", t) })).toBe("载入示例学生 Maya 并显示地图");
  });

  it("sums up each sample in one line from its recorded facts", () => {
    const maya = sampleProfiles().find((p) => p.id === "sample-maya")!;
    expect(sampleSummary(maya, tFor("en"), same)).toBe("Grade 11 · CA, urban · 4 h a week · Devices: smartphone · Evidence items: 1");
    for (const profile of sampleProfiles()) expect(sampleSummary(profile, tFor("en"), same)).not.toMatch(/undefined|null/);
  });

  it("leaves unrecorded facts out instead of guessing", () => {
    const bare = { id: "x", display_name: "Sample student X", is_sample: true, evidence: [] };
    expect(sampleSummary(bare, tFor("en"), same)).toBe("Devices: not provided · Evidence items: 0");
  });
});
