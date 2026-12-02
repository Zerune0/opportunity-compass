import { describe, expect, it } from "vitest";
import { aboutCopy, guideCopy } from "./info-content";

// Every language must carry the same sections in the same order, so a reader never misses a section
// (for example the AI-boundary section) because of the language they chose.
describe("about and guide copy: same sections in every language", () => {
    for (const [name, copy] of [["about", aboutCopy], ["guide", guideCopy]] as const) {
        it(`${name}: en, zh and es have the same number of sections, with the same ids and links`, () => {
            const shape = (lang: "en" | "zh" | "es") => copy[lang].sections.map(s => ({ id: s.id ?? null, href: s.href ?? null, paragraphs: s.paragraphs.length }));
            expect(shape("zh")).toEqual(shape("en"));
            expect(shape("es")).toEqual(shape("en"));
        });
    }
    it("the AI-boundary section is in the same position in every language", () => {
        const position = (lang: "en" | "zh" | "es", pattern: RegExp) => aboutCopy[lang].sections.findIndex(s => pattern.test(s.title));
        const en = position("en", /AI/);
        expect(en).toBeGreaterThanOrEqual(0);
        expect(position("zh", /AI/)).toBe(en);
        expect(position("es", /IA/)).toBe(en);
    });
});
