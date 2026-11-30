import { describe, expect, it } from "vitest";
import { dictionaries, resolveLocale, translate, translateLabel, type Locale, type MessageKey } from "@/messages/catalog";

describe("interface languages", () => {
  it("honors an explicit choice before browser language", () => {
    expect(resolveLocale("es", ["zh-CN", "en-US"])).toBe("es");
    expect(resolveLocale("en", ["es-MX"])).toBe("en");
  });
  it("handles regional locales, unsupported preferences, and missing browser languages", () => {
    expect(resolveLocale(null, ["fr-FR", "zh-TW"])).toBe("zh");
    expect(resolveLocale("invalid", ["es-MX"])).toBe("es");
    expect(resolveLocale(null, [])).toBe("en");
    expect(resolveLocale(null, ["fr"])).toBe("en");
  });
  for (const locale of ["zh", "es"] as Locale[]) {
    it(`${locale} covers every key with matching interpolation variables`, () => {
      expect(Object.keys(dictionaries[locale]).sort()).toEqual(Object.keys(dictionaries.en).sort());
      for (const key of Object.keys(dictionaries.en) as MessageKey[]) {
        const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
        expect(dictionaries[locale][key].trim(), key).not.toBe("");
        expect(placeholders(dictionaries[locale][key]), key).toEqual(placeholders(dictionaries.en[key]));
      }
    });
  }
  it("does not translate or reinterpret interpolated user or catalog text", () => {
    const title = '<script>{name}</script> Official title';
    expect(translate("es", "Open the map for {title}", { title })).toBe(`Abrir el mapa de ${title}`);
    expect(translateLabel("zh", "An unknown future UI label")).toBe("An unknown future UI label");
    expect(translateLabel("es", "constructor")).toBe("constructor");
  });
});

describe("language preference storage (review fix)", () => {
  it("uses the app's oc:v1: prefix and is cleared by Delete everything", async () => {
    const { languageKey } = await import("@/messages/catalog");
    const { PREFERENCE_STORAGE_KEYS } = await import("@/lib/store");
    expect(languageKey).toBe("oc:v1:language");
    expect(PREFERENCE_STORAGE_KEYS).toContain(languageKey);
  });
});
