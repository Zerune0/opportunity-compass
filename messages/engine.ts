import { dictionaries, translate, translateLabel, type Locale, type MessageKey } from "./catalog";
import { translateSiteEngineText } from "./site-engine";

/** Presentation-only matching of complete, known engine sentences. Never call on official excerpts or user text. */
const templates: { pattern: RegExp; key: MessageKey; fields: string[] }[] = [
  { pattern: /^Works toward "(.*)", which the organizer lists as a requirement\.$/, key: 'Works toward "{title}", which the organizer lists as a requirement.', fields: ["title"] },
  { pattern: /^Works toward "(.*)", which the organizer lists as a plus \(not required\)\.$/, key: 'Works toward "{title}", which the organizer lists as a plus (not required).', fields: ["title"] },
  { pattern: /^Prepares "(.*)", which the organizer lists as needed to apply\.$/, key: 'Prepares "{title}", which the organizer lists as needed to apply.', fields: ["title"] },
  { pattern: /^The application itself for (.*)\.$/, key: "The application itself for {title}.", fields: ["title"] },
  { pattern: /^Already covered by (.+)$/, key: "Already covered by {titles}", fields: ["titles"] },
  { pattern: /^Added evidence: (.+)$/, key: "Added evidence: {title}", fields: ["title"] },
  { pattern: /^Removed (\d+) evidence items that are no longer in your Skill Passport$/, key: "Removed {count} evidence items that are no longer in your Skill Passport", fields: ["count"] },
  { pattern: /^At the ([\d.]+) hours? per week in your profile, this route takes about ([\d.]+) weeks?\.$/, key: "At the {hours} hours per week in your profile, this route takes about {weeks} weeks.", fields: ["hours", "weeks"] },
  { pattern: /^At the ([\d.]+) hours? per week in your profile, this route needs no extra weeks of prep\.$/, key: "At the {hours} hours per week in your profile, this route needs no extra weeks of prep.", fields: ["hours"] },
  { pattern: /^Some of the time this route needs is not stated, so at the ([\d.]+) hours? per week in your profile it takes at least ([\d.]+) weeks?; we can't say how long in total\.$/, key: "Some of the time this route needs is not stated, so at the {hours} hours per week in your profile it takes at least {weeks} weeks; we can't say how long in total.", fields: ["hours", "weeks"] },
  { pattern: /^The deadline (\d{4}-\d{2}-\d{2}) has passed, so it is too late to apply this round\.$/, key: "The deadline {date} has passed, so it is too late to apply this round.", fields: ["date"] },
  { pattern: /^Over budget by (\$[\d,.]+) \(this route needs about (\$[\d,.]+); your profile budget is (\$[\d,.]+)\)\.$/, key: "Over budget by {over} (this route needs about {cost}; your profile budget is {budget}).", fields: ["over", "cost", "budget"] },
];

const rationaleKeys = [
  "Learn the basics and prepare application materials first, then build your project. Good if you are just starting and want a solid base.",
  "Start building a project / portfolio early and learn what you need along the way; the work itself can become part of your application. Good if you already know a little and want results soon.",
  "Find a peer or mentor first, then work together, doing the required items first. Good if working alone is hard and you want company or guidance.",
  "Take part in a beginner-friendly verified competition first to build evidence for this opportunity. It is not an official prerequisite.",
] as const satisfies readonly MessageKey[];

export function translateEngineText(locale: Locale, text: string): string {
  if (locale === "en") return text;
  if (Object.hasOwn(dictionaries.en, text)) return translateLabel(locale, text);
  for (const template of templates) {
    const match = template.pattern.exec(text);
    if (match) return translate(locale, template.key, Object.fromEntries(template.fields.map((name, i) => [name, match[i + 1]])));
  }
  for (const key of rationaleKeys) {
    if (text.startsWith(`${key} `)) {
      return `${translate(locale, key)} ${translateEngineText(locale, text.slice(key.length + 1))}`;
    }
  }
  // Blocked-route reasons, alternatives and Journal plan warnings (messages/site-engine.ts).
  // Unknown or historical wording stays intact: never infer a requirement from unfamiliar text.
  return translateSiteEngineText(locale, text) ?? text;
}

/** Only planner-authored note sentences are parsed; captured opportunity names stay literal. */
const planSentences: { pattern: RegExp; key: MessageKey; fields: string[]; labelFields?: string[] }[] = [
  { pattern: /^Order (\d+) by deadline \(deadline (\d{4}-\d{2}-\d{2})\)\./, key: "Order {order} by deadline (deadline {date}).", fields: ["order", "date"] },
  { pattern: /^Order (\d+) by deadline \(no deadline listed\)\./, key: "Order {order} by deadline (no deadline listed).", fields: ["order"] },
  { pattern: /^Hours are from the "(Learning first|Practice first|Community|Beginner competition)" route and count only the required steps \(and the steps they depend on\), skipping steps your evidence already covers\./, key: 'Hours are from the "{route}" route and count only the required steps (and the steps they depend on), skipping steps your evidence already covers.', fields: ["route"], labelFields: ["route"] },
  { pattern: /^Plus ([\d.]+) optional hours? of suggested prep, not counted here\./, key: "Plus {hours} optional hours of suggested prep, not counted here.", fields: ["hours"] },
  { pattern: /^(Resume|Transcript|Personal statement|Recommendation letter|Portfolio|Essay|Other) hours are counted under "(.*)" \(prepared once, reused here\)\./, key: '{material} hours are counted under "{title}" (prepared once, reused here).', fields: ["material", "title"], labelFields: ["material"] },
  { pattern: /^Your (resume|transcript|personal statement|recommendation letter|portfolio|essay|other) is already prepared \(marked ready\), so its time \(about ([\d.]+) hours?\) is not counted\./, key: "Your {material} is already prepared (marked ready), so its time (about {hours} hours) is not counted.", fields: ["material", "hours"], labelFields: ["material"] },
  { pattern: /^No route was available to count hours from\./, key: "No route was available to count hours from.", fields: [] },
  { pattern: /^This order is only a suggestion\./, key: "This order is only a suggestion.", fields: [] },
  { pattern: /^The deadline \((\d{4}-\d{2}-\d{2})\) has passed, so this is not counted in the plan\./, key: "The deadline ({date}) has passed, so this is not counted in the plan.", fields: ["date"] },
  { pattern: /^(Resume|Transcript|Personal statement|Recommendation letter|Portfolio|Essay|Other) can be reused across (\d+) opportunities, so it is counted once \(about ([\d.]+) hours?\); this saves about ([\d.]+) hours?\./, key: "{material} can be reused across {count} opportunities, so it is counted once (about {hours} hours); this saves about {saved} hours.", fields: ["material", "count", "hours", "saved"], labelFields: ["material"] },
  { pattern: /^(Resume|Transcript|Personal statement|Recommendation letter|Portfolio|Essay|Other) needs to be prepared separately for each of these (\d+) opportunities \(or the data doesn't say it can be reused\), so no time is saved\./, key: "{material} needs to be prepared separately for each of these {count} opportunities (or the data doesn't say it can be reused), so no time is saved.", fields: ["material", "count"], labelFields: ["material"] },
];

export function translatePlanNote(locale: Locale, text: string): string {
  if (locale === "en") return text;
  let remaining = text;
  const parts: string[] = [];
  while (remaining) {
    const entry = planSentences.map((rule) => ({ rule, match: rule.pattern.exec(remaining) }))
      .find(({ match }) => match && (remaining.length === match[0].length || remaining[match[0].length] === " "));
    if (!entry?.match) {
      parts.push(translateEngineText(locale, remaining));
      break;
    }
    const { rule, match } = entry;
    const values = Object.fromEntries(rule.fields.map((field, i) => {
      const value = match[i + 1];
      return [field, rule.labelFields?.includes(field)
        ? translateLabel(locale, value[0].toUpperCase() + value.slice(1)) : value];
    }));
    parts.push(translate(locale, rule.key, values));
    remaining = remaining.slice(match[0].length).trimStart();
  }
  return parts.join(" ");
}
