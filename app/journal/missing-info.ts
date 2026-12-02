import { translateLabel, type Locale } from "@/messages/catalog";
import type { Opportunity } from "@/lib/types";

const fields: Record<string, string> = {
  deadline: "Application deadline — check the official page",
  requirements: "Official eligibility requirements",
  cost: "Participation costs",
  "cost.fee_usd": "Participation fee",
  location: "Location and participation format",
  time_commitment: "Program dates and time commitment",
  "time_commitment.hours_per_week": "Weekly program hours",
  "deadline.closing_time": "Exact closing time on the deadline day",
};

/** Presentation only: never changes which information the planner considers missing. */
export function missingInfoLabel(path: string, opportunities: readonly Pick<Opportunity, "id" | "title">[], locale: Locale = "en"): string {
  const ui = (text: string) => translateLabel(locale, text);
  if (path === "options.today") return ui("Planning date — reload this page to try again");
  if (path === "profile.hours_per_week_available") return ui("Your available hours per week — add them in Skill Passport");
  if (path.startsWith("profile.")) return ui("Your profile needs more information — check Skill Passport");
  if (path === "opportunity.deadline.closing_time") return ui("Exact closing time on the deadline day — check the official page");
  if (path.startsWith("opportunity.")) {
    const opportunity = [...opportunities].sort((a, b) => b.id.length - a.id.length)
      .find((opp) => path === `opportunity.${opp.id}` || path.startsWith(`opportunity.${opp.id}.`));
    const title = opportunity?.title ?? ui("An opportunity");
    const field = opportunity ? path.slice(`opportunity.${opportunity.id}`.length + 1) : "";
    return `${title}: ${ui(fields[field] ?? "More opportunity information is needed — check the official page")}`;
  }
  if (/^(options|student|profile|opportunity)\./.test(path)) return ui("More planning information is needed");
  return path;
}
