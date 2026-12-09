import { dictionaries, translate, type Locale, type MessageKey } from "./catalog";

/**
 * More presentation-only adapters for complete, known engine sentences (see engine.ts): blocked-route reasons and
 * alternatives on the Adventure Map, and per-quest warnings in the Quest Journal plan. Quoted requirement labels,
 * official excerpts and opportunity titles are captured and inserted unchanged. Field ids and barrier types become
 * labels. Anything not matched exactly is returned as it was, so nothing is inferred from unfamiliar wording.
 */

type Field = "keep" | "fields" | "barriers" | "range" | "statuses";
type Rule = { pattern: RegExp; key: MessageKey; fields: [name: string, kind: Field][] };

/** One or more quoted labels: "A", "B". */
const QUOTED = String.raw`((?:"[^"]*"(?:, )?)+)`;
const DATE = String.raw`(\d{4}-\d{2}-\d{2})`;

/** Eligibility explanations from lib/eligibility (the ones a blocked route quotes). Values stay as written. */
const explanationRules: Rule[] = [
  { pattern: /^Your profile says grade (\S+); required: grade (.+?)\. (Meets it|Does not meet it)\.$/, key: "map.engine.explain.grade", fields: [["grade", "keep"], ["range", "range"], ["result", "keep"]] },
  { pattern: /^This requires grade (.+?), but your profile has no grade yet, so we can't tell\.$/, key: "map.engine.explain.gradeMissing", fields: [["range", "range"]] },
  { pattern: /^This requires age (.+?), but your profile has no age yet, so we can't tell\.$/, key: "map.engine.explain.ageMissing", fields: [["range", "range"]] },
  { pattern: /^your profile says you are (\S+); required: (.+?)\. (Meets it|Does not meet it)\.$/i, key: "map.engine.explain.age", fields: [["age", "keep"], ["range", "range"], ["result", "keep"]] },
  { pattern: /^This requires living in (.+?), but your profile has no location yet, so we can't tell\.$/, key: "map.engine.explain.countryMissing", fields: [["countries", "keep"]] },
  { pattern: /^Your profile says your country is (\S+); required: (.+?)\. Does not meet it\.$/, key: "map.engine.explain.countryNo", fields: [["country", "keep"], ["countries", "keep"]] },
  { pattern: /^This requires being a citizen or legal resident of (.+?), but your profile has no citizenship \/ residency yet, so we can't tell\.$/, key: "map.engine.explain.citizenMissing", fields: [["countries", "keep"]] },
  { pattern: /^Your profile says your citizenship \/ residency is (.+?); required: (.+?)\. (Meets it|Does not meet it)\.$/, key: "map.engine.explain.citizen", fields: [["mine", "keep"], ["countries", "keep"], ["result", "keep"]] },
  { pattern: /^This requires one of these statuses: (.+?), but your profile has no status yet, so we can't tell\.$/, key: "map.engine.explain.statusMissing", fields: [["statuses", "statuses"]] },
  { pattern: /^Your profile does not list any of the required statuses \((.+?)\)\. If one does apply to you, add it to your profile\.$/, key: "map.engine.explain.statusNo", fields: [["statuses", "statuses"]] },
  { pattern: /^Your profile lists (.+?), which meets the requirement \(any one of: (.+?)\)\.$/, key: "map.engine.explain.statusYes", fields: [["mine", "statuses"], ["statuses", "statuses"]] },
];

/** Sentences that are joined with a space into one reason (lib/match nextCycle / sameFieldCandidate, lib/path/plan). */
const sentenceRules: Rule[] = [
  { pattern: new RegExp(String.raw`^The deadline for this round \(${DATE}\) has passed\.`), key: "map.engine.roundPassed", fields: [["date", "keep"]] },
  { pattern: new RegExp(String.raw`^You don't meet ${QUOTED} yet, but you may as you move up a grade or get older\.`), key: "map.engine.improvable", fields: [["labels", "keep"]] },
  { pattern: new RegExp(String.raw`^With your current weekly hours, none of the suggested routes can be finished before this round's deadline \(${DATE}\)\.`), key: "map.engine.tooLittleTime", fields: [["date", "keep"]] },
  { pattern: new RegExp(String.raw`^You would also need to meet ${QUOTED}, which you can work on yourself\.`), key: "map.engine.fixable", fields: [["labels", "keep"]] },
  { pattern: /^If it runs again, you could aim for the next round\. We can't promise you will be able to apply then; check the latest official rules when it opens\./, key: "map.engine.nextRound", fields: [] },
  { pattern: /^Whether it runs every year is not confirmed — check with the organizer\./, key: "map.engine.yearlyUnconfirmed", fields: [] },
  { pattern: /^A separate opportunity that is also in ([a-z0-9_]+(?:, [a-z0-9_]+)*)\./, key: "map.engine.sameField", fields: [["fields", "fields"]] },
  { pattern: /^You meet its hard requirements that we can check\./, key: "map.engine.meetsCheckable", fields: [] },
  { pattern: new RegExp(String.raw`^Some of its hard requirements need to be confirmed with the organizer: ${QUOTED}\.`), key: "map.engine.confirmRequirements", fields: [["labels", "keep"]] },
  { pattern: /^Based on current info it looks realistically doable \(this says nothing about admission\)\./, key: "map.engine.doable", fields: [] },
  { pattern: /^We don't have enough info yet to tell whether it's realistic for you\./, key: "map.engine.notEnoughInfo", fields: [] },
  { pattern: /^It also has unresolved barriers for you right now \(((?:time|cost|transportation|device)(?:, (?:time|cost|transportation|device))*)\)\./, key: "map.engine.barriersListed", fields: [["types", "barriers"]] },
  { pattern: /^It also has unresolved barriers for you right now\./, key: "map.engine.barriers", fields: [] },
  { pattern: /^This is a sample opportunity from the organizer demo, not a real listing\./, key: "map.engine.organizerDemo", fields: [] },
  { pattern: /^This is a sample posting, not verified on an official site\./, key: "map.engine.samplePosting", fields: [] },
  { pattern: new RegExp(String.raw`^You may meet ${QUOTED} as you move up a grade \/ get older\. Watch for a future round, and check the latest official rules then\.`), key: "map.engine.mayMeetLater", fields: [["labels", "keep"]] },
  { pattern: /^Confirm with the organizer whether it runs every year\./, key: "map.engine.confirmYearly", fields: [] },
  { pattern: /^Look at other verified opportunities in the same field \(([a-z0-9_]+(?:, [a-z0-9_]+)*)\)\./, key: "map.engine.lookSameField", fields: [["fields", "fields"]] },
  { pattern: /^Once you have this and update your profile, you can plan again\./, key: "map.engine.planAgain", fields: [] },
  // Quest Journal plan (lib/planner): the quoted title stays as written.
  { pattern: /^("[^"]*") is not in the plan: you don't meet a hard requirement\./, key: "journal.engine.blocked", fields: [["title", "keep"]] },
  { pattern: /^("[^"]*") is not in the plan: the deadline has passed\./, key: "journal.engine.pastDeadline", fields: [["title", "keep"]] },
  { pattern: /^("[^"]*"): eligibility is not confirmed yet\. Confirm with the organizer before putting in time\./, key: "journal.engine.eligibilityUnknown", fields: [["title", "keep"]] },
  { pattern: /^("[^"]*"): at your weekly hours, this alone may not be finished before the deadline\./, key: "journal.engine.mayNotFinish", fields: [["title", "keep"]] },
  { pattern: /^("[^"]*"): The deadline is today\. We can't tell whether there is still time: check the exact closing time and time zone on the official page\./, key: "journal.engine.deadlineToday", fields: [["title", "keep"]] },
  { pattern: /^You don't meet a hard requirement, so this is not counted in the plan\./, key: "journal.engine.blockedNote", fields: [] },
  { pattern: /^We couldn't work out the hours for this one because its data is incomplete\./, key: "journal.engine.incomplete", fields: [] },
];

/** "You don't meet the hard requirement …": label and official text stay as written; the explanation is translated when known. */
const blockedRequirement = /^You don't meet the hard requirement "(.*?)": ([\s\S]*) Official text: "([\s\S]*)"\.( Once you have this and update your profile, you can plan again\.)?$/;

function hasKey(key: string): key is MessageKey {
  return Object.hasOwn(dictionaries.en, key);
}

/** A snake_case machine value that is a whole word (not part of a link, path or dotted name). */
const MACHINE_VALUE = /(?<![\w/.:=#?&@-])[a-z][a-z0-9]*(?:_[a-z0-9]+)+(?![\w/@-]|\.\w)/g;

/**
 * A machine value as words: its field, skill or status label in this language when the catalog has one, otherwise
 * the value with underscores as spaces (computer_science → "computer science"; an unknown value is never guessed).
 */
export function machineValueLabel(locale: Locale, value: string): string {
  for (const key of [`site.field.${value}`, `site.skill.${value}`, value.replaceAll("_", " ")]) {
    if (hasKey(key)) return translate(locale, key);
  }
  return value.replaceAll("_", " ");
}

/**
 * Sentences that carry text a student typed (app/map/plan-snapshots.ts: the evidence title after "Added evidence: ").
 * They are never rewritten: a title such as my_robot_v2 is the student's own wording.
 */
const USER_TEXT_SENTENCES = [/^Added evidence: /];

/** Quoted data in any of the page languages: "…", “…”, «…». */
const QUOTED_DATA = /("[^"]*"|“[^”]*”|«[^»]*»)/;

/** Everything after this marker is the organizer's official text (which can itself contain straight quotes). */
const OFFICIAL_TEXT = 'Official text: "';

/**
 * English engine text with its snake_case machine values (interests, fields, statuses, skills) shown as words.
 * Left exactly as written: sentences with a student's own text, quoted text ("…", “…”, «…»: requirement labels,
 * titles), and everything from `Official text: "` to the end (official excerpts).
 */
export function readableEngineText(text: string): string {
  if (USER_TEXT_SENTENCES.some((pattern) => pattern.test(text))) return text;
  const official = text.indexOf(OFFICIAL_TEXT);
  const head = official < 0 ? text : text.slice(0, official);
  const tail = official < 0 ? "" : text.slice(official);
  return head.split(QUOTED_DATA).map((part, index) =>
    index % 2 === 1 ? part : part.replace(MACHINE_VALUE, (value) => machineValueLabel("en", value))).join("") + tail;
}

function listLabels(locale: Locale, prefix: string, list: string): string {
  return list.split(", ")
    .map((value) => (hasKey(`${prefix}${value}`) ? translate(locale, `${prefix}${value}` as MessageKey) : value.replaceAll("_", " ")))
    .join(translate(locale, "site.list.separator"));
}

/** lib/eligibility rangeText: "at least 13", "at most 18 years", "14–18 years", "any". Unknown forms stay as written. */
function rangeLabel(locale: Locale, text: string): string {
  const match = /^(?:at least (\d+)|at most (\d+)|(\d+)–(\d+)|(any))( years)?$/.exec(text.trim());
  if (!match) return text;
  const [, least, most, min, max, any, years] = match;
  const range = any ? translate(locale, "map.engine.range.any")
    : least ? translate(locale, "map.engine.range.atLeast", { n: least })
    : most ? translate(locale, "map.engine.range.atMost", { n: most })
    : translate(locale, "map.engine.range.between", { min, max });
  return years && !any ? translate(locale, "map.engine.range.years", { range }) : range;
}

function apply(locale: Locale, rule: Rule, match: RegExpExecArray): string {
  const values: Record<string, string> = {};
  rule.fields.forEach(([name, kind], index) => {
    const value = match[index + 1];
    values[name] = kind === "fields" ? listLabels(locale, "site.field.", value)
      : kind === "barriers" ? listLabels(locale, "map.barrier.", value)
      : kind === "range" ? rangeLabel(locale, value)
      : kind === "statuses" ? value.split(" / ").map((status) => machineValueLabel(locale, status)).join(" / ")
      : value;
  });
  if (values.result) values.result = translate(locale, values.result === "Meets it" ? "map.engine.meets" : "map.engine.doesNotMeet");
  return translate(locale, rule.key, values);
}

function explanationOrNull(locale: Locale, text: string): string | null {
  for (const rule of explanationRules) {
    const match = rule.pattern.exec(text);
    if (match) return apply(locale, rule, match);
  }
  return null;
}

function translateExplanation(locale: Locale, text: string): string {
  return explanationOrNull(locale, text) ?? text;
}

/** Returns the translation, or null when the text is not made only of known sentences. */
export function translateSiteEngineText(locale: Locale, text: string): string | null {
  if (locale === "en") return text;
  const blocked = blockedRequirement.exec(text);
  if (blocked) {
    const [, label, explanation, quote, again] = blocked;
    const base = translate(locale, "map.engine.blockedRequirement", { label, explanation: translateExplanation(locale, explanation), quote });
    return again ? `${base} ${translate(locale, "map.engine.planAgain")}` : base;
  }
  // An eligibility explanation on its own (Quest Details lists one per requirement).
  const explanation = explanationOrNull(locale, text);
  if (explanation !== null) return explanation;
  let remaining = text;
  const parts: string[] = [];
  while (remaining) {
    let matched = false;
    for (const rule of sentenceRules) {
      const match = rule.pattern.exec(remaining);
      if (!match || (remaining.length > match[0].length && remaining[match[0].length] !== " ")) continue;
      parts.push(apply(locale, rule, match));
      remaining = remaining.slice(match[0].length).trimStart();
      matched = true;
      break;
    }
    if (!matched) return null;
  }
  return parts.length ? parts.join(locale === "zh" ? "" : " ") : null;
}
