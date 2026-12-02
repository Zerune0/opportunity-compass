import { describe, expect, it } from "vitest";
import { PAGE_SIZE, boardPage, countLine, moreLabel, nextShowCount, readShowCount, resetShowCount, writeShowCount } from "./board-paging";

describe("Quest Board paging", () => {
    it("shows the first 10 of 41 and offers the next 10", () => {
        const page = boardPage(41, readShowCount(""));
        expect(page).toEqual({ shown: 10, total: 41, left: 31, next: 10 });
        expect(countLine(page)).toBe("Showing 10 of 41 opportunities.");
        expect(moreLabel(page)).toBe("Show 10 more (31 left)");
    });

    it("each click adds 10 until the last partial page, then the button goes away", () => {
        let page = boardPage(41, PAGE_SIZE);
        const seen: number[] = [];
        while (moreLabel(page)) { page = boardPage(41, nextShowCount(page)); seen.push(page.shown); }
        expect(seen).toEqual([20, 30, 40, 41]);
        expect(boardPage(41, 40).next).toBe(1);
        expect(moreLabel(boardPage(41, 40))).toBe("Show 1 more (1 left)");
        expect(countLine(page)).toBe("41 opportunities.");
        expect(moreLabel(page)).toBeNull();
    });

    it("never shows more than the results and has no button for short lists", () => {
        expect(boardPage(4, 30)).toEqual({ shown: 4, total: 4, left: 0, next: 0 });
        expect(moreLabel(boardPage(4, 10))).toBeNull();
        expect(countLine(boardPage(1, 10))).toBe("1 opportunity.");
        expect(countLine(boardPage(0, 10))).toBe("0 opportunities.");
    });

    it("reads ?show= and ignores malformed or too-small values", () => {
        expect(readShowCount("?show=20")).toBe(20);
        expect(readShowCount("q=robot&show=30")).toBe(30);
        for (const bad of ["?show=", "?show=abc", "?show=-5", "?show=2.5", "?show=3", "?show=1e3", "?show=99999"]) expect(readShowCount(bad), bad).toBe(PAGE_SIZE);
        expect(boardPage(41, Number.NaN).shown).toBe(10);
    });

    it("writes ?show= without touching the filters, and the first page has no parameter", () => {
        expect(writeShowCount("q=robot&remote=1", 20)).toBe("q=robot&remote=1&show=20");
        expect(writeShowCount("q=robot&show=20", 10)).toBe("q=robot");
        expect(resetShowCount("?category=research&show=40")).toBe("category=research");
        expect(writeShowCount("", 10)).toBe("");
    });
});
