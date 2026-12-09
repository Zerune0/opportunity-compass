import { translate, type Locale, type MessageKey } from "./catalog";
import { pluralRules } from "./plural";
import { machineValueLabel } from "./site-engine";

/**
 * Presentation-only adapters for the complete, known sentences of lib/eligibility (explanations and confirmations),
 * lib/reachability (summaries and barrier descriptions) and lib/match/explain.ts (match reasons and summaries).
 * Same rules as engine.ts and site-engine.ts: requirement labels, official excerpts, places and dates are captured and
 * inserted unchanged; field ids and barrier types become labels; money stays as written; numbers pick the right plural
 * form. A text that is not made only of these exact sentences returns null, so the page shows it unchanged in English.
 */

type EngineKey = Extract<MessageKey, `map.engine.${string}`>;
type Key = EngineKey extends `map.engine.${infer Rest}` ? Rest : never;
type Values = Record<string, string>;

function tr(locale: Locale, key: Key, values: Values = {}): string {
  return translate(locale, `map.engine.${key}` as MessageKey, values);
}

function isOne(locale: Locale, n: string): boolean {
  const value = Number(n);
  return Number.isFinite(value) && pluralRules(locale).select(value) === "one";
}

/** "1 hour" / "2 horas" / "3 小时". */
function count(locale: Locale, unit: "hours" | "days", n: string): string {
  return tr(locale, `unit.${unit}.${isOne(locale, n) ? "one" : "other"}`, { n });
}

/** One sentence end in this language. */
const end = (locale: Locale) => (locale === "zh" ? "。" : ".");
/** Separator between two clauses that English joins with "; ". */
const semi = (locale: Locale) => (locale === "zh" ? "；" : "; ");
/** Separator between two sentences. */
const space = (locale: Locale) => (locale === "zh" ? "" : " ");
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Quoted data (a requirement label), quote marks in the page language, the label itself unchanged. */
function quoted(locale: Locale, text: string): string {
  return locale === "zh" ? `“${text}”` : `"${text}"`;
}

/** "A, B and C" in this language. */
function joinAnd(locale: Locale, items: string[], andKey: Key = "list.and"): string {
  if (items.length <= 1) return items.join("");
  let and = tr(locale, andKey);
  // Spanish "y" becomes "e" before an /i/ sound ("y e" is not needed before "hie-", "ya-").
  if (locale === "es" && /^h?[iíIÍ](?![aeiouáéíóú])/.test(items[items.length - 1])) and = " e ";
  return items.slice(0, -1).join(translate(locale, "site.list.separator")) + and + items[items.length - 1];
}

function listOf(locale: Locale, items: string[]): string {
  return items.join(translate(locale, "site.list.separator"));
}

/** "A", "B" (a list of quoted labels as lib/ writes it) → its labels, or null when it is not exactly that. */
function parseQuoted(text: string): string[] | null {
  if (!/^"[^"]*"(?:, "[^"]*")*$/.test(text)) return null;
  return [...text.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
}

function quotedList(locale: Locale, text: string): string | null {
  const labels = parseQuoted(text);
  return labels && listOf(locale, labels.map((label) => quoted(locale, label)));
}

/** "A, B" where every item is a known phrase. */
function parseCommaList(text: string, vocab: readonly string[]): string[] | null {
  if (vocab.includes(text)) return [text];
  for (const item of vocab) {
    if (!text.startsWith(`${item}, `)) continue;
    const rest = parseCommaList(text.slice(item.length + 2), vocab);
    if (rest) return [item, ...rest];
  }
  return null;
}

/** lib/format joinAnd output ("A", "A and B", "A, B and C") where every item is a known phrase. */
function parseJoinAnd(text: string, vocab: readonly string[]): string[] | null {
  if (vocab.includes(text)) return [text];
  for (let i = text.indexOf(" and "); i >= 0; i = text.indexOf(" and ", i + 1)) {
    const last = text.slice(i + 5);
    if (!vocab.includes(last)) continue;
    const head = parseCommaList(text.slice(0, i), vocab);
    if (head) return [...head, last];
  }
  return null;
}

// ───────────────────────────── vocabularies (exact lib/ wording) ─────────────────────────────

/** Missing-information names: lib/reachability MISSING_ZH and lib/match/explain.ts FIELD_LABEL. */
const INFO: Record<string, Key> = {
  "which devices you have": "info.devices",
  "how much you can pay yourself": "info.budget",
  "your transportation": "info.transport",
  "hours you have each week": "info.hoursAvailable",
  "the official fee (not clear on the website)": "info.fee",
  "whether you must pay for travel (not clear on the website)": "info.travel",
  "weekly hours needed during the program (not clear on the website)": "info.weekly",
  "the deadline (date format can't be read)": "info.deadline",
  "today's date": "info.today",
  "the exact closing time and time zone on the deadline day": "info.closingTime",
  "whether it is online or in person (not clear on the website)": "info.format",
  "where exactly it takes place (the state or city is not given)": "info.location",
  "how many hours you have each week": "info.hoursEachWeek",
  "your skills": "info.skills",
  "your status (for example high school student)": "info.statuses",
  "your citizenship / legal residency": "info.citizenships",
  "where you live": "info.region",
  "your grade": "info.grade",
  "your age": "info.age",
  "your evidence entries": "info.evidence",
  "the official fee": "info.officialFee",
  "whether participants must pay for their own travel": "info.travelCost",
  "how many hours per week the program needs": "info.weeklyNeeded",
  "the deadline (the date given cannot be read)": "info.deadlineUnreadable",
  "whether it takes place online or in person": "info.formatKnown",
  "where exactly it takes place": "info.place",
};
const INFO_LABELS = Object.keys(INFO);

/** joinAnd of missing-information names, or null when any item is unknown. */
function infoList(locale: Locale, text: string): string | null {
  const items = parseJoinAnd(text, INFO_LABELS);
  return items && joinAnd(locale, items.map((item) => tr(locale, INFO[item])));
}

/** lib/eligibility fillProfileHint field names. */
const PROFILE_FIELD: Record<string, Key> = {
  grade: "elig.field.grade",
  age: "elig.field.age",
  "country / region": "elig.field.region",
  "state / province": "elig.field.state",
  "citizenship / legal residency": "elig.field.citizenship",
  status: "elig.field.status",
  skills: "elig.field.skills",
};
const PROFILE_FIELDS = Object.keys(PROFILE_FIELD).map(escape).join("|");

/** lib/reachability DEVICE_ZH / lib/match DEVICE_LABEL. */
const DEVICE: Record<string, Key> = {
  "a laptop": "device.laptop",
  "a desktop computer": "device.desktop",
  "a smartphone": "device.smartphone",
  "a tablet": "device.tablet",
  "a webcam": "device.webcam",
  "reliable home internet": "device.home_internet",
};
const DEVICE_NOUN: Record<string, Key> = {
  laptop: "deviceNoun.laptop",
  "desktop computer": "deviceNoun.desktop",
  smartphone: "deviceNoun.smartphone",
  tablet: "deviceNoun.tablet",
  webcam: "deviceNoun.webcam",
};

function deviceList(locale: Locale, text: string): { text: string; n: number } | null {
  const items = parseJoinAnd(text, Object.keys(DEVICE));
  return items && { text: joinAnd(locale, items.map((item) => tr(locale, DEVICE[item]))), n: items.length };
}

/** lib/reachability transport barrier reasons. */
const TRANSPORT_REASON: Record<string, Key> = {
  "this is in person / hybrid, and right now you have almost no way to get there on your own": "transport.none",
  "this is in person / hybrid, and your transportation is limited": "transport.limited",
  "the organizer says you must pay for your own travel, so good local transportation is not enough": "transport.travelLocal",
  "the organizer says you must pay for your own travel": "transport.travel",
};

/** lib/match natureText. */
const NATURE: Record<string, Key> = {
  "you may meet it later as you move up a grade": "elig.nature.grade",
  "you may meet it later as you get older": "elig.nature.age",
  "something you can work on yourself": "elig.nature.fixable",
  "not something you can change by preparing": "elig.nature.fixed",
};

const OWN: Record<string, Key> = {
  "you have almost no way to get to in-person places on your own": "own.none",
  "your transportation is limited": "own.limited",
};
const OWNS = Object.keys(OWN).map(escape).join("|");

/** lib/match BARRIER_NAME → the existing barrier labels. */
const BARRIER_NAME: Record<string, MessageKey> = {
  time: "map.barrier.time",
  cost: "map.barrier.cost",
  transportation: "map.barrier.transportation",
  device: "map.barrier.device",
};

const TRANSPORT_SUPPORT: Record<string, "subsidy" | "alt" | "both" | "support"> = {
  "travel subsidy and alternative way to take part": "both",
  "travel subsidy": "subsidy",
  "alternative way to take part": "alt",
  "transportation support": "support",
};
const TRANSPORT_SUPPORTS = Object.keys(TRANSPORT_SUPPORT).map(escape).join("|");

/** Interest / field tags (machine values), shown as their labels. */
const TAGS = String.raw`([a-z0-9_]+(?:, [a-z0-9_]+)*)`;
function tagList(locale: Locale, text: string): string {
  return listOf(locale, text.split(", ").map((tag) => machineValueLabel(locale, tag)));
}

const N = String.raw`(\d+(?:\.\d+)?)`;
const MONEY = String.raw`(\$\d+(?:\.\d+)?)`;
const DATE = String.raw`([^()]+)`;

// ───────────────────────────── sentences ─────────────────────────────

type Rule = { re: RegExp; render: (locale: Locale, m: RegExpExecArray) => string | null };
const rule = (source: string, render: Rule["render"]): Rule => ({ re: new RegExp(`^${source}`), render });

/** Fixed sentences with nothing inserted. */
const EXACT: Record<string, Key> = {
  "This can't be checked automatically (for example, it needs an interview, a recommendation or a manual review by the organizer).": "elig.manual",
  "You meet every hard official requirement we can check.": "elig.meetsAll",
  "You haven't added any interests yet, so we can't compare them with this opportunity's fields. You can add them in your Skill Passport.": "interest.noInterests",
  "This opportunity lists no fields, so we can't compare it with your interests.": "interest.noFields",
  "We can't compare this opportunity with your interests.": "interest.error",
  "It runs online, so you can take part without traveling.": "fmt.online",
  "The organizer has not said whether this is online or in person. Confirm the format with the organizer.": "fmt.unknown",
  "The opportunity information doesn't say clearly whether it is online or in person. Confirm it with the organizer.": "fmt.unclearData",
  "Getting there still has an unresolved issue (such as paying for your own travel); see the transportation reason.": "fmt.travelOpen",
  "The time support the organizer approved covers the extra hours per week you would need.": "time.support",
  "No deadline is listed (it may be rolling); check the official page.": "time.noDeadline",
  "The organizer says financial aid is available, but that does not mean you have it.": "cost.aid",
  "The fee waiver the organizer approved covers the you were short.": "cost.waiverCoversNoAmount",
  "The official fee is not clear.": "cost.unclear",
  "We can't tell yet whether it fits what you can pay.": "cost.cantTell",
  "There is no fee, and the required prep has no listed cost.": "cost.free",
  "It doesn't list any required devices.": "dev.none",
  "Support the organizer approved covers a required device.": "dev.supportGeneric",
  "The home internet support the organizer approved covers the home internet requirement.": "dev.internet",
  "There is a pending support request for this; it is not in effect yet (pending is not approved).": "pending.one",
  "Based on current info, this is realistically doable. Reachable does not mean admitted.": "reach.doable",
  "If you meet it later, check the official requirements again at that time, since they can change.": "elig.later",
  "You can't apply this round because you don't meet a hard requirement.": "sum.blockedGeneric",
};

/** lib/match formatReason "It is in person[ in X]" / "It is hybrid (partly in person[ in X])"; the place stays as written. */
const WHAT = String.raw`(It is hybrid \(partly in person(?: in (.+?))?\)|It is in person(?: in (.+?))?)`;
function what(locale: Locale, m: RegExpExecArray, at: number): string {
  const [whole, hybridPlace, inPersonPlace] = [m[at], m[at + 1], m[at + 2]];
  if (whole.startsWith("It is hybrid")) return hybridPlace ? tr(locale, "what.hybridAt", { place: hybridPlace }) : tr(locale, "what.hybrid");
  return inPersonPlace ? tr(locale, "what.inPersonAt", { place: inPersonPlace }) : tr(locale, "what.inPerson");
}
const AWAY = "(country|state)";
const away = (locale: Locale, value: string) => tr(locale, value === "country" ? "fmt.away.country" : "fmt.away.state");

/** lib/match missingText: "To check it, fill in … in your Skill Passport, confirm … with the organizer and reload …." */
function checkParts(locale: Locale, inner: string): string | null {
  const m = /^(?:fill in (.+?) in your Skill Passport)?(?:(?:, | and )?confirm (.+?) with the organizer)?(?:(?:, | and )?(reload the page so it can pass today's date))?$/.exec(inner);
  if (!m) return null;
  const [, fill, confirm, reload] = m;
  const english: string[] = [];
  const parts: string[] = [];
  if (fill) {
    const labels = infoList(locale, fill);
    if (!labels) return null;
    english.push(`fill in ${fill} in your Skill Passport`);
    parts.push(tr(locale, "check.fill", { labels }));
  }
  if (confirm) {
    const labels = infoList(locale, confirm);
    if (!labels) return null;
    english.push(`confirm ${confirm} with the organizer`);
    parts.push(tr(locale, "check.confirm", { labels }));
  }
  if (reload) {
    english.push(reload);
    parts.push(tr(locale, "check.reload"));
  }
  // The separators must be exactly lib/format joinAnd's.
  const joined = english.length <= 1 ? english.join("") : `${english.slice(0, -1).join(", ")} and ${english[english.length - 1]}`;
  if (!parts.length || joined !== inner) return null;
  return tr(locale, "check.lead", { parts: joinAnd(locale, parts, "list.andThen") });
}

const hours = (locale: Locale, n: string) => count(locale, "hours", n);

const SENTENCES: Rule[] = [
  // ── eligibility explanations ──
  rule(String.raw`Your profile says your country is (.+?), which is in the required list \((.+?)\)\. Meets it\.`,
    (l, m) => tr(l, "elig.countryYes", { country: m[1], countries: m[2] })),
  rule(String.raw`Your profile says your location is (.+?); required state \/ province: (.+?)\. (Meets it|Does not meet it)\.`,
    (l, m) => tr(l, "elig.state", { location: m[1], states: m[2], result: translate(l, m[3] === "Meets it" ? "map.engine.meets" : "map.engine.doesNotMeet") })),
  rule(String.raw`Your country matches, but this also requires state \/ province (.+?), and your profile has no state \/ province, so we can't tell\.`,
    (l, m) => tr(l, "elig.stateMissing", { states: m[1] })),

  // ── barrier descriptions (lib/reachability) ──
  rule(String.raw`Needs (${Object.keys(DEVICE).map(escape).join("|")}), which is not in your profile\.`,
    (l, m) => tr(l, "barrier.device", { device: tr(l, DEVICE[m[1]]) })),
  rule(String.raw`Required prep alone costs about ${MONEY}, over your budget of ${MONEY}; (?:after the approved waiver of ${MONEY}, )?you are short at least ${MONEY} \(the official fee is not clear, so the real cost may be higher\)\.`,
    (l, m) => m[3]
      ? tr(l, "barrier.costNoFeeWaiver", { prep: m[1], budget: m[2], waiver: m[3], rest: m[4] })
      : tr(l, "barrier.costNoFee", { prep: m[1], budget: m[2], rest: m[4] })),
  rule(String.raw`Needs about ${MONEY} \(application \/ program fee ${MONEY}(?: \+ required prep costs ${MONEY})?\), over your budget of ${MONEY}; you are short ${MONEY}\.`,
    (l, m) => m[3]
      ? tr(l, "barrier.costWithPrep", { need: m[1], fee: m[2], prep: m[3], budget: m[4], short: m[5] })
      : tr(l, "barrier.cost", { need: m[1], fee: m[2], budget: m[4], short: m[5] })),
  rule(String.raw`Transportation barrier: ((?:${Object.keys(TRANSPORT_REASON).map(escape).join("|")})(?:; (?:${Object.keys(TRANSPORT_REASON).map(escape).join("|")}))*)\.`,
    (l, m) => tr(l, "barrier.transport", { reasons: m[1].split("; ").map((reason) => tr(l, TRANSPORT_REASON[reason])).join(semi(l)) })),
  rule(String.raw`The program needs about ${N} hours? per week; you have ${N} hours? per week, so you are short ${N} hours? per week\.`,
    (l, m) => tr(l, "barrier.weekly", { need: hours(l, m[1]), have: hours(l, m[2]), short: hours(l, m[3]) })),
  rule(String.raw`The deadline \(${DATE}\) has passed, so you can't apply this round\. Watch for the next round or similar opportunities in the same field\.`,
    (l, m) => tr(l, "barrier.deadlinePassed", { date: m[1] })),
  rule(String.raw`The deadline is today \(${DATE}\)\. About ${N} hours? of required prep (?:is|are) not done, and that can't be finished today\.`,
    (l, m) => tr(l, isOne(l, m[2]) ? "barrier.deadlineToday.one" : "barrier.deadlineToday.other", { date: m[1], hours: hours(l, m[2]) })),
  rule(String.raw`Before the deadline \(${N} days? left\) you need about ${N} hours? of required prep\. At ${N} hours? per week that is not enough; you are short about ${N} hours? per week \(rounded up to 0\.5 hours\)\.`,
    (l, m) => tr(l, "barrier.prepShort", { days: count(l, "days", m[1]), prep: hours(l, m[2]), have: hours(l, m[3]), short: hours(l, m[4]) })),
  rule(String.raw`There are (\d+) pending support requests for this; they are not in effect yet \(pending is not approved\)\.`,
    (l, m) => tr(l, "pending.other", { count: m[1] })),

  // ── match: interest ──
  rule(String.raw`Matches your interests: ${TAGS}\.`, (l, m) => tr(l, "interest.match", { tags: tagList(l, m[1]) })),
  rule(String.raw`None of your interests match this opportunity's fields \(${TAGS}\)\.`, (l, m) => tr(l, "interest.none", { fields: tagList(l, m[1]) })),

  // ── match: format ──
  rule(String.raw`(It is hybrid \(partly in person\)|It is in person), but the organizer has not said where( \(only the country is given\))?, so we can't tell whether you can get there\. Confirm the location with the organizer\.`,
    (l, m) => tr(l, "fmt.unclear", { lead: tr(l, m[2] ? "fmt.leadCountry" : "fmt.lead", { what: tr(l, m[1] === "It is in person" ? "what.inPerson" : "what.hybrid") }) })),
  rule(String.raw`(It is hybrid \(partly in person\)|It is in person), but the organizer has not said where( \(only the country is given\))?\. Your profile says (${OWNS}); the organizer approved transportation support, but without the location we can't confirm it is enough\. Confirm the location with the organizer\.`,
    (l, m) => tr(l, "fmt.unclearSupport", { lead: tr(l, m[2] ? "fmt.leadCountry" : "fmt.lead", { what: tr(l, m[1] === "It is in person" ? "what.inPerson" : "what.hybrid") }), own: tr(l, OWN[m[3]]) })),
  rule(String.raw`${WHAT}\. We can't tell from your profile whether that is in your state; use the two-letter state code in your Skill Passport, or check with the organizer how travel works\.`,
    (l, m) => tr(l, "fmt.stateUnclear", { what: what(l, m, 1) })),
  rule(String.raw`${WHAT}, which is outside your ${AWAY}\. Reliable local transportation does not show that you can get there, and getting there has an unresolved issue \(such as paying for your own travel\); see the transportation reason\.`,
    (l, m) => tr(l, "fmt.outsideOpen", { what: what(l, m, 1), away: away(l, m[4]) })),
  rule(String.raw`${WHAT}, which is outside your ${AWAY}; the transportation support the organizer approved covers getting there\.`,
    (l, m) => tr(l, "fmt.outsideCovered", { what: what(l, m, 1), away: away(l, m[4]) })),
  rule(String.raw`${WHAT}, which is outside your ${AWAY}; the organizer says participants do not pay for their own travel\. Confirm how travel is arranged\.`,
    (l, m) => tr(l, "fmt.outsideNoTravelCost", { what: what(l, m, 1), away: away(l, m[4]) })),
  rule(String.raw`${WHAT}, which is outside your ${AWAY}\. Reliable local transportation does not show that you can get there\. Check with the organizer how travel works and who pays for it\.`,
    (l, m) => tr(l, "fmt.outsideCheck", { what: what(l, m, 1), away: away(l, m[4]) })),
  rule(String.raw`${WHAT}, and your profile says you can reliably get to places nearby\. Check how far it is from you\.`,
    (l, m) => tr(l, "fmt.nearby", { what: what(l, m, 1) })),
  rule(String.raw`${WHAT}\. Your profile says (${OWNS}), but the transportation support the organizer approved covers getting there\.`,
    (l, m) => tr(l, "fmt.supportCovers", { what: what(l, m, 1), own: tr(l, OWN[m[4]]) })),
  rule(String.raw`${WHAT}, and your profile says (${OWNS})\.`,
    (l, m) => tr(l, "fmt.own", { what: what(l, m, 1), own: tr(l, OWN[m[4]]) })),
  rule(String.raw`${WHAT}\. Your profile doesn't say what transportation you have, so we can't tell whether getting there works for you\. Fill it in in your Skill Passport\.`,
    (l, m) => tr(l, "fmt.noTransport", { what: what(l, m, 1) })),

  // ── match: time ──
  rule(String.raw`The program needs about ${N} hours? per week and you have ${N} hours? per week\.`,
    (l, m) => tr(l, "time.fits", { need: hours(l, m[1]), have: hours(l, m[2]) })),
  rule(String.raw`(?:The deadline \(${DATE}\) is today|${N} days? (?:is|are) left before the deadline \(${DATE}\))(; no required prep is left|; your required prep is about ${N} hours?|; your required prep \(about ${N} hours?\) fits with that support|; your required prep \(about ${N} hours?\) fits in that time at your weekly hours)\.`,
    (l, m) => {
      const [, today, days, date, prep, about, support, fits] = m;
      const left = today ? tr(l, "time.leftToday", { date: today })
        : tr(l, isOne(l, days) ? "time.leftDays.one" : "time.leftDays.other", { days: count(l, "days", days), date });
      const rest = about ? tr(l, "time.prepAbout", { hours: hours(l, about) })
        : support ? tr(l, "time.prepFitsSupport", { hours: hours(l, support) })
        : fits ? tr(l, "time.prepFits", { hours: hours(l, fits) })
        : prep === "; no required prep is left" ? tr(l, "time.prepNone") : null;
      return rest === null ? null : `${left}${rest}${end(l)}`;
    }),
  rule(String.raw`We can't fully check the time yet: (.+?) (?:is|are) missing or unclear\.`, (l, m) => {
    const labels = infoList(l, m[1]);
    return labels && tr(l, "time.missing", { labels });
  }),
  rule(String.raw`To check it, (.+?)\.`, (l, m) => checkParts(l, m[1])),

  // ── match: cost ──
  rule(String.raw`Required prep alone \(about ${MONEY}\) fits your budget of ${MONEY}, but the total may be more\.`,
    (l, m) => tr(l, "cost.prepFits", { prep: m[1], budget: m[2] })),
  rule(String.raw`Required prep alone \(about ${MONEY}\) is more than your budget of ${MONEY}; it only fits once the ${MONEY} of support the organizer approved is added, and the official fee may make the total higher\.`,
    (l, m) => tr(l, "cost.prepOver", { prep: m[1], budget: m[2], waived: m[3] })),
  rule(String.raw`Approved support already covers ${MONEY} of it, so about ${MONEY} is still uncovered\.`,
    (l, m) => tr(l, "cost.partial", { cover: m[1], rest: m[2] })),
  rule(String.raw`The fee waiver the organizer approved covers the ${MONEY} you were short\.`,
    (l, m) => tr(l, "cost.waiverCovers", { short: m[1] })),
  rule(String.raw`It costs about ${MONEY}(?: \(fee ${MONEY} \+ required prep ${MONEY}\))?(?:, within your budget of ${MONEY})?\.`,
    (l, m) => tr(l, "cost.about", {
      need: m[1],
      breakdown: m[2] ? tr(l, "cost.breakdown", { fee: m[2], prep: m[3] }) : "",
      within: m[4] ? tr(l, "cost.within", { budget: m[4] }) : "",
    })),

  // ── match: devices ──
  rule(String.raw`It needs (.+?)\. Your profile doesn't say which devices you have, so we can't tell\. Fill it in in your Skill Passport\.`, (l, m) => {
    const devices = deviceList(l, m[1]);
    return devices && tr(l, "dev.needsUnknown", { devices: devices.text });
  }),
  rule(String.raw`You have the required (device|devices) \((.+?)\)\.`, (l, m) => {
    const devices = deviceList(l, m[2]);
    if (!devices || (m[1] === "device") !== (devices.n === 1)) return null;
    return tr(l, devices.n === 1 ? "dev.have.one" : "dev.have.other", { devices: devices.text });
  }),
  rule(String.raw`The (${Object.keys(DEVICE_NOUN).map(escape).join("|")}) loan the organizer approved covers the \1 requirement\.`,
    (l, m) => tr(l, "dev.loan", { noun: tr(l, DEVICE_NOUN[m[1]]) })),

  // ── match: transportation ──
  rule(String.raw`The organizer approved a (${TRANSPORT_SUPPORTS}), but (.+?) (?:is|are) not clear, so we can't confirm it is enough\.`, (l, m) => {
    const labels = infoList(l, m[2]);
    return labels && tr(l, "tr.approvedUnclear", { what: tr(l, `tr.whatA.${TRANSPORT_SUPPORT[m[1]]}`), labels });
  }),
  rule(String.raw`The (${TRANSPORT_SUPPORTS}) the organizer approved covers getting there\.`,
    (l, m) => tr(l, "tr.covers", { what: tr(l, `tr.what.${TRANSPORT_SUPPORT[m[1]]}`) })),
  rule(String.raw`We can't fully check transportation yet: (.+?) (?:is|are) missing or unclear\.`, (l, m) => {
    const labels = infoList(l, m[1]);
    return labels && tr(l, "tr.missing", { labels });
  }),
  rule(String.raw`No transportation barrier: your transportation is (reliable|listed in your profile)( and the organizer does not require you to pay for your own travel)?\.`,
    (l, m) => tr(l, m[1] === "reliable" ? "tr.noBarrierReliable" : "tr.noBarrierListed", { travel: m[2] ? tr(l, "tr.noTravelCost") : "" })),

  // Fixed sentences last, so a longer sentence that starts the same way is tried first.
  ...Object.entries(EXACT).map(([english, key]) => rule(escape(english), (l) => tr(l, key))),
];

/** A text made only of known sentences, joined in this language; null when any part is not recognised. */
function sentences(locale: Locale, text: string): string | null {
  let rest = text;
  const out: string[] = [];
  while (rest) {
    let next: string | null = null;
    for (const { re, render } of SENTENCES) {
      const m = re.exec(rest);
      if (!m || (m[0].length < rest.length && rest[m[0].length] !== " ")) continue;
      const shown = render(locale, m);
      if (shown === null) continue;
      out.push(shown);
      next = rest.slice(m[0].length).trimStart();
      break;
    }
    if (next === null) return null;
    rest = next;
  }
  return out.length ? out.join(space(locale)) : null;
}

// ───────────────────────────── whole texts ─────────────────────────────

/** "…: eligibility to confirm with the organizer: "A", "B"; missing info: x, y" (lib/reachability summary). */
function needs(locale: Locale, text: string): string | null {
  const CONFIRM = "eligibility to confirm with the organizer: ";
  const MISSING = "missing info: ";
  let confirm: string | null = null;
  let missing: string | null = null;
  if (text.startsWith(MISSING)) missing = text.slice(MISSING.length);
  else if (text.startsWith(CONFIRM)) {
    const body = text.slice(CONFIRM.length);
    const at = body.lastIndexOf(`; ${MISSING}`);
    if (at >= 0) {
      confirm = body.slice(0, at);
      missing = body.slice(at + 2 + MISSING.length);
    } else confirm = body;
  } else return null;
  const parts: string[] = [];
  if (confirm !== null) {
    const labels = quotedList(locale, confirm);
    if (!labels) return null;
    parts.push(tr(locale, "reach.needs.confirm", { labels }));
  }
  if (missing !== null) {
    const items = parseCommaList(missing, INFO_LABELS);
    if (!items) return null;
    parts.push(tr(locale, "reach.needs.missing", { items: listOf(locale, items.map((item) => tr(locale, INFO[item]))) }));
  }
  return parts.join(semi(locale));
}

/** `"label" (note); "label" (note)` with notes from a fixed list. */
function items(locale: Locale, text: string, note: (english: string) => string | null): string | null {
  const out: string[] = [];
  const item = /"([^"]*)" \(([^()]*)\)/y;
  let at = 0;
  while (at < text.length) {
    if (out.length) {
      if (!text.startsWith("; ", at)) return null;
      at += 2;
    }
    item.lastIndex = at;
    const m = item.exec(text);
    if (!m) return null;
    const shown = note(m[2]);
    if (shown === null) return null;
    out.push(locale === "zh" ? `“${m[1]}”（${shown}）` : `"${m[1]}" (${shown})`);
    at = item.lastIndex;
  }
  return out.length ? out.join(semi(locale)) : null;
}

function blocked(locale: Locale, text: string): string | null {
  if (text === "the deadline for this round has passed") return tr(locale, "sum.blockedDeadline");
  if (text === "of unresolved barriers") return tr(locale, "sum.blockedAny");
  const one = /^of an unresolved (time|cost|transportation|device) barrier$/.exec(text);
  if (one) return tr(locale, "sum.blockedOne", { name: translate(locale, BARRIER_NAME[one[1]]) });
  const many = /^of unresolved (.+) barriers$/.exec(text);
  const names = many && parseJoinAnd(many[1], Object.keys(BARRIER_NAME));
  return names && names.length > 1 ? tr(locale, "sum.blockedMany", { names: joinAnd(locale, names.map((name) => translate(locale, BARRIER_NAME[name]))) }) : null;
}

function interestClause(locale: Locale, text: string): string | null {
  if (text === "it doesn't overlap with your listed interests") return tr(locale, "sum.interestNo");
  if (text === "we can't compare it with your interests yet") return tr(locale, "sum.interestUnknown");
  const m = new RegExp(String.raw`^it matches your interests \(${TAGS}\)$`).exec(text);
  return m && tr(locale, "sum.interestYes", { tags: tagList(locale, m[1]) });
}

/** lib/match summarize: clauses joined with "; ", first letter capitalised, one final period. */
function clauses(locale: Locale, parts: (string | null)[]): string | null {
  if (parts.some((part) => part === null)) return null;
  const joined = (parts as string[]).join(semi(locale));
  return `${locale === "zh" ? joined : capitalize(joined)}${end(locale)}`;
}

const INTEREST = String.raw`(it matches your interests \([a-z0-9_, ]+\)|it doesn't overlap with your listed interests|we can't compare it with your interests yet)`;
const QUOTED = String.raw`("[^"]*"(?:, "[^"]*")*)`;
const WARNING = "The deadline is today. We can't tell whether there is still time: check the exact closing time and time zone on the official page.";

const WHOLE: Rule[] = [
  // ── eligibility confirmations: the official text is the rest of the sentence, kept as written ──
  rule(String.raw`Confirm with the organizer \(or check it yourself\), using the official text: "([\s\S]*)"\.$`, (l, m) => tr(l, "elig.confirmSelf", { quote: m[1] })),
  rule(String.raw`Confirm with the organizer, using the official text: "([\s\S]*)"\.$`, (l, m) => tr(l, "elig.confirm", { quote: m[1] })),
  rule(String.raw`Add your (${PROFILE_FIELDS}) to your profile first\. Still unsure\? Confirm with the organizer using the official text: "([\s\S]*)"\.$`,
    (l, m) => tr(l, "elig.fillFirst", { field: tr(l, PROFILE_FIELD[m[1]]), quote: m[2] })),
  rule(String.raw`Confirm with the organizer which date age is counted on, using the official text: "([\s\S]*)"\.$`, (l, m) => tr(l, "elig.confirmAgeDate", { quote: m[1] })),
  rule(String.raw`Confirm with the organizer which date age is counted on and whether you qualify, using the official text: "([\s\S]*)"\.$`, (l, m) => tr(l, "elig.confirmAgeQualify", { quote: m[1] })),
  rule(String.raw`The result depends on your birthday\. Confirm with the organizer which date age is counted on and whether you qualify, using the official text: "([\s\S]*)"\.$`, (l, m) => tr(l, "elig.confirmBirthday", { quote: m[1] })),
  rule(String.raw`This depends on a date calculation\. Confirm with the organizer whether you meet the age rule on (.+?), using the official text: "([\s\S]*)"\.$`, (l, m) => tr(l, "elig.confirmAgeOn", { date: m[1], quote: m[2] })),

  // ── reachability summary ──
  rule(String.raw`Not reachable right now: you don't meet the hard requirement "([\s\S]*)"\.$`, (l, m) => tr(l, "reach.notReachableReq", { label: m[1] })),
  rule(String.raw`Not reachable right now: ([\s\S]+?)(?: \(plus (\d+) more unresolved barriers?\))?$`, (l, m) => {
    const reason = sentences(l, m[1]);
    if (reason === null) return null;
    // The reason is a whole sentence; after the colon it continues in lower case (not in Chinese).
    const head = tr(l, "reach.notReachable", { reason: l === "zh" ? reason : reason.charAt(0).toLowerCase() + reason.slice(1) });
    return m[2] ? `${head}${space(l)}${tr(l, isOne(l, m[2]) ? "reach.plusMore.one" : "reach.plusMore.other", { count: m[2] })}` : head;
  }),
  rule(String.raw`We can't tell yet if this is reachable\. ([\s\S]+)\.$`, (l, m) => {
    const shown = needs(l, m[1]);
    return shown && tr(l, "reach.unknown", { needs: l === "zh" ? shown : capitalize(shown) });
  }),
  rule(String.raw`${escape(WARNING)}(?: Also: ([\s\S]+)\.)?$`, (l, m) => {
    const head = translate(l, WARNING as MessageKey);
    if (!m[1]) return head;
    const shown = needs(l, m[1]);
    return shown && `${head}${space(l)}${tr(l, "reach.also", { needs: shown })}`;
  }),
  rule(String.raw`Based on current info, this is realistically doable \((\d+) barriers? resolved by approved support\)\. Reachable does not mean admitted\.$`,
    (l, m) => tr(l, isOne(l, m[1]) ? "reach.doableResolved.one" : "reach.doableResolved.other", { count: m[1] })),

  // ── match: eligibility reason ──
  rule(String.raw`You don't meet (?:this hard official requirement|(\d+) hard official requirements): ([\s\S]+?)(?:, and (\d+) more)?\.( If you meet it later, check the official requirements again at that time, since they can change\.)?$`, (l, m) => {
    const list = items(l, m[2], (note) => (Object.hasOwn(NATURE, note) ? tr(l, NATURE[note]) : null));
    if (list === null) return null;
    const more = m[3] ? tr(l, "elig.more", { count: m[3] }) : "";
    const lead = m[1] ? tr(l, "elig.notMet.other", { count: m[1], items: list, more }) : m[3] ? null : tr(l, "elig.notMet.one", { items: list });
    return lead && (m[4] ? `${lead}${space(l)}${tr(l, "elig.later")}` : lead);
  }),
  rule(String.raw`We can't check (?:this hard requirement|(\d+) hard requirements) yet: ([\s\S]+?)(?:, and (\d+) more)?\. We did not guess\.$`, (l, m) => {
    const list = items(l, m[2], (note) => {
      if (note === "confirm with the organizer") return tr(l, "elig.action.confirm");
      const fill = new RegExp(String.raw`^fill in your (${PROFILE_FIELDS}) in your Skill Passport$`).exec(note);
      return fill && tr(l, "elig.action.fill", { field: tr(l, PROFILE_FIELD[fill[1]]) });
    });
    if (list === null) return null;
    const more = m[3] ? tr(l, "elig.more", { count: m[3] }) : "";
    return m[1] ? tr(l, "elig.unknown.other", { count: m[1], items: list, more }) : m[3] ? null : tr(l, "elig.unknown.one", { items: list });
  }),

  // ── match: summary ──
  rule(String.raw`You can't apply this round because you don't meet the hard requirement "([\s\S]*)"(?: \(and (\d+) more hard requirements?\))?\.$`,
    (l, m) => tr(l, "sum.blocked", { label: m[1], more: m[2] ? tr(l, isOne(l, m[2]) ? "sum.more.one" : "sum.more.other", { count: m[2] }) : "" })),
  rule(String.raw`Right now you don't meet the hard requirement "([\s\S]*)"(?: \(and (\d+) more hard requirements?\))? — (this is something|these are things) you can work on yourself\.$`,
    (l, m) => tr(l, m[3] === "this is something" ? "sum.fixable" : "sum.fixableMany", {
      label: m[1], more: m[2] ? tr(l, isOne(l, m[2]) ? "sum.more.one" : "sum.more.other", { count: m[2] }) : "",
    })),
  rule(String.raw`First confirm with the organizer \(or fill in your profile\) whether you qualify: ${QUOTED}(?: and (\d+) more)?(?:; even then, it is not realistic right now because (.+?)|; we also still need (.+?))?; ${INTEREST}\.$`, (l, m) => {
    const labels = quotedList(l, m[1]);
    const first = labels && tr(l, "sum.confirm", { labels, extra: m[2] ? tr(l, "sum.extra", { count: m[2] }) : "" });
    const why = m[3] ? blocked(l, m[3]) : undefined;
    const need = m[4] ? infoList(l, m[4]) : undefined;
    const second = why === undefined && need === undefined ? undefined
      : why !== undefined ? why && tr(l, "sum.evenThen", { blocked: why })
      : need && tr(l, "sum.alsoNeed", { labels: need });
    return clauses(l, second === undefined ? [first, interestClause(l, m[5])] : [first, second, interestClause(l, m[5])]);
  }),
  rule(String.raw`You meet the hard requirements we can check and, based on current info, it is within reach \(this is not a prediction of admission\); ${INTEREST}\.$`,
    (l, m) => clauses(l, [tr(l, "sum.reachable"), interestClause(l, m[1])])),
  rule(String.raw`You meet the hard requirements we can check, but it is not realistic right now because (.+?); ${INTEREST}\.$`, (l, m) => {
    const why = blocked(l, m[1]);
    return clauses(l, [why && tr(l, "sum.notRealistic", { blocked: why }), interestClause(l, m[2])]);
  }),
  rule(String.raw`You meet the hard requirements we can check, but we can't tell yet whether it is realistic: we still need (.+?); ${INTEREST}\.$`, (l, m) => {
    const need = m[1] === "some details" ? tr(l, "info.someDetails") : infoList(l, m[1]);
    return clauses(l, [need && tr(l, "sum.cantTell", { labels: need }), interestClause(l, m[2])]);
  }),
];

/**
 * The translation of a complete eligibility / reachability / match text, or null when it is not made only of known
 * sentences (the caller then shows it unchanged).
 */
export function translateMatchEngineText(locale: Locale, text: string): string | null {
  if (locale === "en") return null;
  for (const { re, render } of WHOLE) {
    const m = re.exec(text);
    if (!m) continue;
    const shown = render(locale, m);
    if (shown !== null) return shown;
  }
  return sentences(locale, text);
}
