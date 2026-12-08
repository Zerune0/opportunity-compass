import { describe, expect, it } from "vitest";
import { estimateTextWidth, fitText, textMeasurers } from "./fit-text";

describe("map node labels fit their box", () => {
  const measure = (value: string) => estimateTextWidth(value, 17);

  it("keeps a short title as it is", () => {
    expect(fitText("Python basics", 259, measure)).toBe("Python basics");
  });

  it("counts Chinese characters as full width, so they are cut earlier than Latin letters", () => {
    expect(estimateTextWidth("数据", 17)).toBe(34);
    expect(estimateTextWidth("ab", 17)).toBeCloseTo(21.08);
    const zh = fitText("完成一组 Python 入门练习并整理成一份公开的学习笔记和作品集说明", 259, measure);
    expect(zh.endsWith("…")).toBe(true);
    expect(measure(zh)).toBeLessThanOrEqual(259);
    const en = fitText("Explore one public climate dataset in a short notebook", 259, measure);
    expect(en.endsWith("…")).toBe(true);
    expect(measure(en)).toBeLessThanOrEqual(259);
    expect(Array.from(en).length).toBeGreaterThan(Array.from(zh).length);
  });

  it("never splits a character outside the Basic Multilingual Plane", () => {
    const text = "𠀀".repeat(40);
    const fitted = fitText(text, 100, measure);
    expect(Array.from(fitted).every((char) => char === "𠀀" || char === "…")).toBe(true);
  });

  it("falls back to the estimate without a DOM", () => {
    const [title, kind] = textMeasurers([17, 16]);
    expect(title("数据")).toBe(34);
    expect(kind("数据")).toBe(32);
  });
});
