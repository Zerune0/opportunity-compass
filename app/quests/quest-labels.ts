import type { Opportunity } from "../../lib/types";
import { dictionaries, translate, type MessageKey, type MessageValues } from "../../messages/catalog";
import { CATALOG_SAMPLE_SOURCE_LABEL, CONNECT_POST_TAG, ORGANIZER_DEMO_SOURCE_LABEL, ORGANIZER_DEMO_TAG, localRecordTag, sourceLabelFor } from "../../lib/sample-origin";

/** The `t` from useTranslation(). Every helper defaults to English, so callers without a language keep the old text. */
export type Translate = (key: MessageKey, values?: MessageValues) => string;
export const englishT: Translate = (key, values) => translate("en", key, values);

const categoryKeys: Record<Opportunity["category"], MessageKey> = {
    research: "quests.category.research", scholarship: "quests.category.scholarship", hackathon: "quests.category.hackathon",
    competition: "quests.category.competition", internship: "quests.category.internship", fellowship: "quests.category.fellowship",
    summer_program: "quests.category.summer_program", public_service: "quests.category.public_service", project: "quests.category.project",
    other: "quests.category.other",
};
const formatKeys: Record<Opportunity["location"]["format"], MessageKey> = {
    online: "quests.format.online", hybrid: "quests.format.hybrid", in_person: "quests.format.in_person", unknown: "quests.format.unknown",
};

/** Display text shared by the Quest Board cards (Adventure) and table (Classic), so both views say the same thing. */
export const categories: Record<Opportunity["category"], string> = Object.fromEntries(
    Object.entries(categoryKeys).map(([value, key]) => [value, englishT(key)])) as Record<Opportunity["category"], string>;
export const formats: Record<Opportunity["location"]["format"], string> = Object.fromEntries(
    Object.entries(formatKeys).map(([value, key]) => [value, englishT(key)])) as Record<Opportunity["location"]["format"], string>;

/** Category (type) name in the current language; an unexpected value is shown as stored. */
export function categoryText(category: string, t: Translate = englishT): string {
    return Object.hasOwn(categoryKeys, category) ? t(categoryKeys[category as Opportunity["category"]]) : category;
}
export function formatText(format: Opportunity["location"]["format"], t: Translate = englishT): string {
    return Object.hasOwn(formatKeys, format) ? t(formatKeys[format]) : t("quests.format.unknown");
}
/** "City, State, Country" exactly as recorded (place names are catalog data, never translated); "" when none. */
export function placeText(o: Opportunity): string {
    return [o.location.city, o.location.state, o.location.country].filter(Boolean).join(", ");
}

export function deadlineText(o: Opportunity, t: Translate = englishT): string {
    return o.deadline ?? t("quests.unknownConfirm");
}
export function locationText(o: Opportunity, t: Translate = englishT): string {
    return placeText(o) || (o.location.format === "online" ? t("quests.location.online") : o.location.format === "unknown" ? t("quests.format.unknownConfirm") : t("quests.unknownConfirm"));
}
/** Classic table "Format & location" cell: the format once, then the place (no repeated "Format unknown"). */
export function formatAndLocationText(o: Opportunity, t: Translate = englishT): string {
    const place = placeText(o);
    if (place) return `${formatText(o.location.format, t)}; ${place}`;
    if (o.location.format === "unknown") return t("quests.format.unknownConfirm");
    if (o.location.format === "online") return t("quests.location.online");
    return t("quests.location.unknownPlace", { format: formatText(o.location.format, t) });
}
export function hoursText(o: Opportunity, t: Translate = englishT): string {
    return o.time_commitment.hours_per_week == null ? t("quests.hours.unknown") : t("quests.hours.perWeek", { hours: o.time_commitment.hours_per_week });
}
export function durationText(o: Opportunity, t: Translate = englishT): string {
    const weeks = o.time_commitment.total_weeks;
    return weeks == null ? t("quests.duration.unknown") : t(weeks === 1 ? "quests.duration.one" : "quests.duration.other", { weeks });
}
export function feeText(o: Opportunity, t: Translate = englishT): string {
    return o.cost.fee_usd == null ? t("quests.unknownConfirm") : o.cost.fee_usd === 0 ? t("quests.fee.free") : `$${o.cost.fee_usd}`;
}
export function verifiedLabel(o: Opportunity, t: Translate = englishT): string {
    return o.source_tier === "user_posted" ? t("quests.verifiedLabel.sample") : t("quests.verifiedLabel");
}
/** User-posted and sample opportunities have no official page to link to. */
export function showsOfficialLink(o: Opportunity): boolean {
    return o.source_tier !== "user_posted" && !o.is_sample;
}

const tierKeys = { official: "quests.source.official", trusted_aggregator: "quests.source.trusted_aggregator", user_posted: "quests.source.user_posted" } as const satisfies Record<string, MessageKey>;
/** The "Source" text (lib/sample-origin decides which one applies; this only picks the words for it). */
export function sourceText(o: Opportunity, t: Translate = englishT): string {
    const tier = o.source_tier ?? "official";
    const tierLabel = t(Object.hasOwn(tierKeys, tier) ? tierKeys[tier as keyof typeof tierKeys] : "quests.source.official");
    const label = sourceLabelFor(o, tierLabel);
    if (label === ORGANIZER_DEMO_SOURCE_LABEL) return t("quests.source.organizerDemo");
    if (label === CATALOG_SAMPLE_SOURCE_LABEL) return t("quests.source.catalogSample");
    return label;
}

/**
 * The warning tag for a local (not catalog) record, in the current language: the shared sample-origin wording, whose
 * translations are in the main dictionary. `short` is the saved-comparison wording. null for catalog entries.
 */
export function localRecordText(o: Opportunity, t: Translate = englishT, short = false): string | null {
    const tag = localRecordTag(o, short ? englishT("quests.tag.postedShort") : CONNECT_POST_TAG);
    if (tag === null) return null;
    if (tag !== ORGANIZER_DEMO_TAG && tag !== CONNECT_POST_TAG) return t("quests.tag.postedShort");
    // Shared wording owned by lib/sample-origin: translated only while the dictionary has that exact text.
    return Object.hasOwn(dictionaries.en, tag) ? t(tag as MessageKey) : tag;
}
