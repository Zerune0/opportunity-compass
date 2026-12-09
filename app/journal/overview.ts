import { evidenceCoveringTask } from "@/lib/journal";
import type { JournalEntry, JournalTask, Opportunity, StudentProfile } from "@/lib/types";

export type OverviewItem = { entry: JournalEntry; opportunity: Opportunity };
export type OverviewTask = OverviewItem & { task: JournalTask };

/**
 * What the Journal's Overview tab lists. An application counts as active when its opportunity is known, it was not
 * withdrawn, the organizer has not confirmed the student ineligible (eligibility_confirmation "rejected"), and its
 * deadline (if any) is today or later. Upcoming deadlines, active applications, current tasks and the next action all
 * come from this one list, earliest deadline first (no deadline last). The Applications tab still shows every entry.
 *
 * Current tasks and the next action are the tasks still to do: not ticked done, and (when the profile is given) not
 * already covered by the student's Skill Passport evidence. Coverage uses the planner's own rule (evidenceCoveringTask),
 * so a step the Adventure Map shows as skipped is never listed here as a to-do. When the opportunity is blocked (the
 * map shows no routes) coverage is still judged from the evidence alone. Ready Journal materials do not count, as on
 * the map.
 */
export function journalOverview(
  entries: readonly JournalEntry[],
  findOpportunity: (id: string) => Opportunity | undefined,
  today: string,
  profile?: StudentProfile | null,
): { active: OverviewItem[]; tasks: OverviewTask[]; next: OverviewTask | undefined } {
  const active = entries.flatMap((entry) => {
    const opportunity = findOpportunity(entry.opportunity_id);
    return opportunity && entry.application !== "withdrawn" && entry.eligibility_confirmation !== "rejected"
      && (!opportunity.deadline || opportunity.deadline >= today)
      ? [{ entry, opportunity }]
      : [];
  }).sort((left, right) => (left.opportunity.deadline ?? "9999").localeCompare(right.opportunity.deadline ?? "9999"));
  const tasks = active.flatMap(({ entry, opportunity }) => entry.tasks.filter((task) => !task.done && evidenceCoveringTask(profile, opportunity, task).length === 0).map((task) => ({ entry, task, opportunity })));
  return { active, tasks, next: tasks[0] };
}
