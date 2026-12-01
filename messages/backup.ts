import { translate, type Locale, type MessageKey } from "./catalog";

const exact: Record<string, MessageKey> = {
  "This is not an Opportunity Compass backup.": "backup.error.not_backup",
  "This file is larger than 2 MB, so it is not an Opportunity Compass backup.": "backup.error.too_large",
  "This file could not be read as a backup.": "backup.error.unreadable",
  "This file is not an Opportunity Compass backup.": "backup.error.wrong_file",
  "This backup has an unknown format version and cannot be read.": "backup.error.unknown_version",
  "This backup has no data section.": "backup.error.no_data",
  "This file could not be read as an Opportunity Compass backup.": "backup.error.unreadable_app",
  "This browser does not allow saving data, so nothing was imported.": "backup.error.no_storage",
  "Could not read the data currently stored in this browser, so nothing was imported.": "backup.error.current_unreadable",
  "This browser could not save the imported data (storage may be full). Your previous data was kept.": "backup.error.save_restored",
  "This browser could not save the imported data (storage may be full), and some previous data could not be restored.": "backup.error.save_restore_failed",
  "Profile: the date of birth was not a valid date and was removed.": "backup.warning.birth_date",
  "Profile: the profile in this file is not valid and was skipped.": "backup.warning.profile",
};

const sectionKeys: Record<string, MessageKey> = {
  Profile: "data.profile",
  "Saved opportunities": "data.row.saved_opportunities",
  "Organizer grants": "data.row.grants",
  "Journal entries": "data.row.journal_entries",
  Materials: "data.row.materials",
  "Plan history": "data.row.plan_snapshots",
  "Opportunities posted in this browser": "data.row.user_posted_opportunities",
  "Sharing settings": "data.row.share_settings",
  Invitations: "data.row.invitations",
  "Map view preference": "backup.section.view_preference",
};

/** Translate only known backup diagnostics. Unknown source text stays intact. */
export function backupText(locale: Locale, value: string): string {
  const key = exact[value];
  if (key) return translate(locale, key);

  let match = value.match(/^This backup was made by a newer version of Opportunity Compass \(format (\d+)\)\. This version can only read format (\d+)\.$/);
  if (match) return translate(locale, "backup.error.newer_version", { newer: match[1], current: match[2] });

  match = value.match(/^Ignored an unknown section "([^"]*)"\.$/);
  if (match) return translate(locale, "backup.warning.unknown_section", { section: match[1] });

  match = value.match(/^(.+): this section is not a list and was skipped\.$/);
  if (match && sectionKeys[match[1]]) return translate(locale, "backup.warning.not_list", { section: translate(locale, sectionKeys[match[1]]) });

  match = value.match(/^(.+): (\d+) (invalid|duplicate) items? (?:was|were) skipped\.$/);
  if (match && sectionKeys[match[1]]) {
    const count = Number(match[2]);
    const kind = match[3] === "invalid" ? "invalid" : "duplicate";
    return translate(locale, `backup.warning.${kind}.${count === 1 ? "one" : "many"}`, { section: translate(locale, sectionKeys[match[1]]), count });
  }

  match = value.match(/^(\d+) organizer grants? (?:was|were) marked as Sample: this app only has simulated support\.$/);
  if (match) return translate(locale, Number(match[1]) === 1 ? "backup.warning.sample_grants.one" : "backup.warning.sample_grants.many", { count: match[1] });

  match = value.match(/^Journal entries: (\d+) official links? (?:was|were) not an http\(s\) link and (?:was|were) removed\.$/);
  if (match) return translate(locale, Number(match[1]) === 1 ? "backup.warning.bad_urls.one" : "backup.warning.bad_urls.many", { count: match[1] });

  if (value === "Map view preference: the value in this file is not valid and was skipped.") return translate(locale, "backup.warning.view_preference");
  return value;
}
