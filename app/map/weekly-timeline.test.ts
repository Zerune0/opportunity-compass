import { describe, expect, it } from "vitest";
import { weeklyTimeline } from "./weekly-timeline";

describe("weekly timeline", () => {
  it("places steps by cumulative hours at the weekly capacity", () => {
    expect(weeklyTimeline([{ id: "a", hours: 6 }, { id: "b", hours: 3 }], 4)).toEqual({
      weeks: 3,
      entries: [{ id: "a", start: 1, end: 2 }, { id: "b", start: 2, end: 3 }],
    });
  });

  it("a 0-hour last step after hours that exactly fill whole weeks stays in the last week (heading and items agree)", () => {
    const timeline = weeklyTimeline([{ id: "a", hours: 4 }, { id: "b", hours: 4 }, { id: "submit", hours: 0 }], 4);
    expect(timeline.weeks).toBe(2);
    expect(timeline.entries.at(-1)).toEqual({ id: "submit", start: 2, end: 2 });
    for (const entry of timeline.entries) expect(entry.end).toBeLessThanOrEqual(timeline.weeks);
  });

  it("a 0-hour first step is in week 1; skipped steps are left out", () => {
    expect(weeklyTimeline([{ id: "z", hours: 0 }, { id: "s", hours: 5, skipped: true }, { id: "a", hours: 2 }], 4)).toEqual({
      weeks: 1,
      entries: [{ id: "z", start: 1, end: 1 }, { id: "a", start: 1, end: 1 }],
    });
  });

  it("only 0-hour steps: one week", () => {
    expect(weeklyTimeline([{ id: "z", hours: 0 }], 4)).toEqual({ weeks: 1, entries: [{ id: "z", start: 1, end: 1 }] });
  });
});
