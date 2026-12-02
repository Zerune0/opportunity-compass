/**
 * The weekly timeline under a route's steps (./AdventureMap.tsx): which week(s) each remaining step falls in, at the
 * student's weekly hours, and how many weeks that takes in all (the heading's count).
 *
 * - Skipped steps are left out.
 * - A 0-hour step belongs to the week in which the previous step ends (week 1 when it comes first), so it never
 *   shows a week after the heading's count.
 * Pure function with tests (./weekly-timeline.test.ts).
 */
export interface TimelineStep {
  id: string;
  hours: number;
  skipped?: boolean;
}

export interface WeeklyTimeline {
  /** Weeks in all (at least 1); no item ends after it. */
  weeks: number;
  entries: { id: string; start: number; end: number }[];
}

export function weeklyTimeline(steps: readonly TimelineStep[], hoursPerWeek: number): WeeklyTimeline {
  let hours = 0;
  const entries: WeeklyTimeline["entries"] = [];
  for (const step of steps) {
    if (step.skipped) continue;
    if (step.hours <= 0) {
      const week = Math.max(1, Math.ceil(hours / hoursPerWeek));
      entries.push({ id: step.id, start: week, end: week });
      continue;
    }
    const start = Math.floor(hours / hoursPerWeek) + 1;
    hours += step.hours;
    entries.push({ id: step.id, start, end: Math.max(start, Math.ceil(hours / hoursPerWeek)) });
  }
  return { weeks: Math.max(1, Math.ceil(hours / hoursPerWeek)), entries };
}
