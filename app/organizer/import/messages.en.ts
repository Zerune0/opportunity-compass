/**
 * /organizer/import（以及 /organizer、/organizer/barriers 上和导入有关的几句）的全部英文文字：一张平铺的模板表。
 *
 * 规则（给维护 messages/ 的队友）：
 * - 键是稳定的点分代码，都以 `import.` 开头；顺序就是 buildTranslationList（./messages.meta）列出的顺序。
 * - 模板里只有 `{name}` 占位符（与 messages/catalog.ts 的 translate() 相同，只替换一次）；没有复数逻辑，
 *   也没有在模板里拼条件。措辞不同的情况（一列 / 多列、有没有建议的写法）用不同的键；数量尽量用不分单复数的写法。
 * - 机器值（列名如 hours_per_week、取值如 reliable、州代码）和用户内容（原始表头、单元格的值）都作为参数传入，
 *   不翻译、不改动。
 * - 提案原文必须逐字保留的几句（识别列 / 模板外的列的拒绝说明、第 3 节的 4 个行内错误例子、导入成功的标题）
 *   由 ./present.test.ts 核对。
 * 每个键在哪里出现、示例参数见 ./messages.meta.ts。
 */
export const IMPORT_MESSAGES = {
  // ── 入口：/organizer 与 /organizer/barriers ──
  'import.entry.demo_link': 'Import your own anonymous student list',
  'import.entry.import_link': 'Import an anonymous student list',
  'import.entry.back_to_organizer': 'Back to Organizer',
  'import.entry.organizer.meta_title': 'Organizer · Opportunity Compass',
  'import.entry.organizer.meta_description':
    'Import an anonymous list of your students, one row per student. The file is read in your browser and never uploaded.',
  'import.entry.organizer.heading': 'Organizer',
  'import.entry.organizer.intro':
    'This area is for people who run programs for students, such as teachers, counselors and community groups. Start by importing an anonymous list of your students: one row per student, with no names or other details that could identify anyone. The file is read in your browser and never uploaded.',
  'import.entry.organizer.not_available':
    'Reports on an imported list, such as the barrier summary and What-if, are not available yet.',
  'import.entry.barriers.meta_title': 'Barrier summary · Opportunity Compass',
  'import.entry.barriers.meta_description': 'Barrier summary for an imported anonymous student list. Not available yet.',
  'import.entry.barriers.heading': 'Barrier summary',
  'import.entry.barriers.not_available': 'The barrier summary for an imported student list is not available yet.',

  // ── 导入页：页头 ──
  'import.page.meta_title': 'Import a student list · Opportunity Compass',
  'import.page.meta_description':
    'Import an anonymous list of your students, one row per student. The file is read in this browser and never uploaded.',
  'import.page.heading': 'Import an anonymous student list',
  'import.page.privacy.local': 'Your file is read in this browser only. It is never uploaded, and nothing from it is saved.',
  'import.page.privacy.no_identifiers':
    'The list must not contain names, schools, email addresses, phone numbers, addresses, dates of birth or ID numbers. A file with a column like that is not imported.',
  'import.page.privacy.one_row': 'Use one row per student.',

  // ── 导入页：模板下载 ──
  'import.page.template.heading': 'Download the template',
  'import.page.template.intro':
    'Open the file in a spreadsheet program such as Excel, Google Sheets or Numbers, and fill in one row per student. To save it as CSV: in Excel, choose Save As and pick "CSV UTF-8 (Comma delimited)"; in Google Sheets, choose File > Download > Comma-separated values (.csv). Both files are made in this browser.',
  'import.page.template.download_empty': 'Download the empty template (.csv)',
  'import.page.template.download_example': 'Download an example file with {count} made-up students (.csv)',
  'import.page.template.download_started': 'Download started: {file}',
  'import.page.template.download_failed': 'This browser could not create the file. Try again, or use another browser.',

  // ── 导入页：每列填什么 ──
  'import.page.columns.heading': 'What goes in each column',
  'import.page.columns.intro':
    'The first row must have the column names below, in any order. You can leave out a column you do not have; it is then unknown for every student.',
  'import.page.columns.rule.empty': 'An empty cell means unknown. It is never guessed or filled in from another column.',
  'import.page.columns.rule.zero':
    '0 is a value, not unknown: 0 in {budget} means the student can spend nothing, and 0 in {hours} means no time at all.',
  'import.page.columns.rule.devices_none':
    '{none} in {devices} means the student has none of these devices. An empty cell means you do not know.',
  'import.page.columns.rule.transport_none':
    '{none} in {transport} means the student basically cannot get to in-person events. An empty cell means you do not know.',
  'import.page.columns.rule.status_empty':
    'In {status}, list every status that applies: a status that is not listed counts as not applying. There is no {none}; leave the cell empty if the student did not say.',
  'import.page.columns.rule.lists': 'In {devices} and {status}, separate several values with semicolons ({separator}), not commas.',
  'import.page.columns.allowed_label': 'Allowed values:',
  'import.column.grade.help':
    "The student's grade: 9 = 9th grade, 13 to 16 = college years 1 to 4, 17 = graduate school. Leave empty if you don't know.",
  'import.column.grade.allowed': 'Whole number from {min} to {max}',
  'import.column.age_band.help': "The student's age group. Leave empty if you don't know.",
  'import.column.age_band.allowed': 'One of: {values}',
  'import.column.country.help': "Two-letter code of the country the student lives in, such as US. Leave empty if you don't know.",
  'import.column.country.allowed': 'ISO two-letter country code, such as US or MX. The United Kingdom is GB, not UK.',
  'import.column.state.help':
    'For US students, the two-letter state code, such as CA. For other countries, the state or province name. Fill in {country} too, or leave both empty.',
  'import.column.state.allowed':
    'US: two-letter code (50 states and {codes}). Other countries: up to {max} letters, spaces, hyphens, apostrophes or periods',
  'import.column.hours_per_week.help': "Hours per week the student can spend. 0 means no time at all; leave empty if you don't know.",
  'import.column.hours_per_week.allowed': 'Number from {min} to {max}; decimals allowed',
  'import.column.budget_usd.help': "US dollars the student can spend. 0 means nothing at all; leave empty if you don't know.",
  'import.column.budget_usd.allowed': 'Number from {min} to {max}, with no $ sign or commas',
  'import.column.transport.help':
    "Whether the student can get to in-person events. {none} means they basically cannot; leave empty if you don't know.",
  'import.column.transport.allowed': 'One of: {values}',
  'import.column.devices.help':
    "Devices the student can use reliably, separated by semicolons. Write {none} if they have none of these; leave empty if you don't know.",
  'import.column.devices.allowed': 'Any of: {values} (separate with {separator}), or {none} on its own',
  'import.column.self_reported_status.help':
    'List every status that applies to the student, separated by semicolons. A status that is not listed counts as not applying. Leave the cell empty if the student did not say.',
  'import.column.self_reported_status.allowed': 'Any of: {values} (separate with {separator})',

  // ── 导入页：选文件 ──
  'import.page.file.heading': 'Choose your file',
  'import.page.file.label': 'CSV file, one row per student',
  'import.page.file.hint': 'Up to {max_mb} MB and {max_rows} students. The file is read in this browser and is not uploaded.',
  'import.page.file.hint_again':
    'The file box is cleared after each try, so you can fix your file and choose it again. Choosing another file replaces the result below.',

  // ── 导入页：结果区 ──
  'import.sr.result_region': 'Import result',
  'import.page.result.empty': 'No list imported yet.',
  'import.page.result.removed_heading': 'List removed',
  'import.page.result.removed': 'The imported list was removed from this page. Nothing was saved anywhere.',

  // ── 整份拒绝 ──
  'import.rejected.title': 'This file was not imported.',
  'import.rejected.read_failed':
    'This page could not read or check the file. Choose it again. If that does not work, save a new copy of the file and choose that.',
  'import.rejected.not_csv':
    'It is not a .csv file. In your spreadsheet program, save or download the list as "CSV UTF-8 (Comma delimited)" and choose that file.',
  'import.rejected.file_too_large':
    'It is larger than {max_mb} MB, the most this page accepts. Check that the file has only the template columns and no more than {max_rows} student rows.',
  'import.rejected.not_utf8':
    'Some characters could not be read, so the file is probably not saved as UTF-8. In Excel, choose Save As and pick "CSV UTF-8 (Comma delimited)", then choose the new file.',
  'import.rejected.unclosed_quote':
    'A quotation mark that starts in row {row} is never closed, so the rows after it cannot be read. Open the file in your spreadsheet program, save it as "CSV UTF-8 (Comma delimited)" again, and choose the new file.',
  'import.rejected.empty_file': 'It is empty. Download the template, fill in one row per student, and choose that file.',
  'import.rejected.wrong_delimiter.semicolon':
    'Its values are separated by semicolons, not commas. In your spreadsheet program, save it as "CSV UTF-8 (Comma delimited)" and choose the new file.',
  'import.rejected.wrong_delimiter.tab':
    'Its values are separated by tabs, not commas. In your spreadsheet program, save it as "CSV UTF-8 (Comma delimited)" and choose the new file.',
  'import.rejected.too_many_columns':
    'Its header row has {count} cells, more than the {max_columns} this page accepts. Keep only the template columns, delete any empty columns after them, and choose the file again.',
  'import.rejected.no_template_columns':
    "Its first row does not have any of the template column names ({columns}). Put the template's column names in the first row, or download the template and copy your data into it.",
  'import.rejected.identifying_column.one': 'It has a column that could identify a student: {column}.',
  'import.rejected.identifying_column.many': 'It has columns that could identify a student: {columns}.',
  'import.rejected.identifying_column.rule.one':
    'Opportunity Compass does not accept names, schools, email addresses, phone numbers, home addresses, dates of birth or ID numbers in this list. Delete that column from your file and choose it again.',
  'import.rejected.identifying_column.rule.many':
    'Opportunity Compass does not accept names, schools, email addresses, phone numbers, home addresses, dates of birth or ID numbers in this list. Delete those columns from your file and choose it again.',
  'import.rejected.nothing_saved': 'Nothing from this file was saved or sent anywhere.',
  'import.rejected.unknown_column.one': 'It has a column that is not in the template: {column}.',
  'import.rejected.unknown_column.many': 'It has columns that are not in the template: {columns}.',
  'import.rejected.unknown_column.rule.one':
    'Only the nine template columns are accepted, so that nothing identifying is imported by accident. Delete that column, or download the template and copy your data into it.',
  'import.rejected.unknown_column.rule.many':
    'Only the nine template columns are accepted, so that nothing identifying is imported by accident. Delete those columns, or download the template and copy your data into it.',
  'import.rejected.unnamed_column.one':
    'Column {letter} has values but no column name. Only the nine template columns are accepted. Delete that column, or download the template and copy your data into it.',
  'import.rejected.unnamed_column.many':
    'Columns {letters} have values but no column name. Only the nine template columns are accepted. Delete those columns, or download the template and copy your data into it.',
  'import.rejected.duplicate_column': 'The column "{column}" appears more than once (columns {letters}). Keep one and delete the others.',
  'import.rejected.no_student_rows':
    'It has a header row but no student rows. Add one row per student under the header and choose it again.',
  'import.rejected.too_many_rows':
    'It has {count} student rows, more than the {max_rows} this page can take. Choose a list of up to {max_rows} students.',
  'import.header_ref': '"{header}" (column {letter})',

  // ── 有行内错误（整份不导入） ──
  'import.notice.row_errors_summary':
    'Problems found: {problems}. Rows with a problem: {rows}. Fix them in your file and choose it again.',
  'import.page.row_errors.nothing_imported':
    'Nothing from this file was imported. Row numbers are the row numbers in your spreadsheet program.',
  'import.sr.problems_region': 'Problems to fix (scrolls horizontally)',
  'import.page.row_errors.caption': 'Problems to fix',
  'import.page.row_errors.col_row': 'Row',
  'import.page.row_errors.col_column': 'Column',
  'import.page.row_errors.col_problem': 'Problem',
  'import.page.row_errors.whole_row': 'Whole row',
  'import.row.cell_count_mismatch':
    'Number of cells in this row: {actual}. In the header row: {expected}. Look for a missing cell or a value with a comma in it (such as 1,200), and fix the row.',
  'import.row.grade_invalid':
    '"{value}" is not a whole number from {min} to {max}. Use a number such as 9 for 9th grade, or leave the cell empty if you don\'t know.',
  'import.row.grade_invalid.suggested':
    '"{value}" is not a whole number from {min} to {max}. Use {suggested} for {grade_name}, or leave the cell empty if you don\'t know.',
  'import.grade_name.1': '1st grade',
  'import.grade_name.2': '2nd grade',
  'import.grade_name.3': '3rd grade',
  'import.grade_name.4': '4th grade',
  'import.grade_name.5': '5th grade',
  'import.grade_name.6': '6th grade',
  'import.grade_name.7': '7th grade',
  'import.grade_name.8': '8th grade',
  'import.grade_name.9': '9th grade',
  'import.grade_name.10': '10th grade',
  'import.grade_name.11': '11th grade',
  'import.grade_name.12': '12th grade',
  'import.row.age_band_invalid': '"{value}" is not one of: {allowed}. Leave the cell empty if you don\'t know.',
  'import.row.age_band_invalid.suggested': '"{value}" is not one of: {allowed}. Use {suggested}, or leave the cell empty if you don\'t know.',
  'import.row.country_invalid':
    '"{value}" is not a two-letter country code, such as US or MX. Leave the cell empty if you don\'t know.',
  'import.row.country_invalid.suggested': '"{value}" is not a two-letter country code. Use {suggested}.',
  'import.row.country_not_iso': '"{value}" is not the ISO two-letter country code. Use {suggested}.',
  'import.row.state_without_country': 'State is filled in, but country is empty. Add the two-letter country code, or clear the state.',
  'import.row.state_placeholder': '"{value}" is not a state or province name. Leave the cell empty if you don\'t know.',
  'import.row.state_us_code_in_canada':
    '"{value}" is a US state code, not a Canadian province or territory code. If the student lives in the United States, {country} should be US.',
  'import.row.state_us_name': '"{value}" is not a two-letter US state code. Use {code}.',
  'import.row.state_us_invalid':
    '"{value}" is not a two-letter US state code. Use a code such as CA or NY, or leave the cell empty if you don\'t know.',
  'import.row.state_invalid':
    '"{value}" is not a state or province name. Use up to {max} letters, spaces, hyphens, apostrophes or periods, or leave the cell empty if you don\'t know.',
  'import.row.hours_invalid':
    '"{value}" is not a number from {min} to {max}. Use a number such as 6 or 2.5, or leave the cell empty if you don\'t know.',
  'import.row.hours_invalid.suggested': '"{value}" is not a plain number. Write it as {suggested}, or leave the cell empty if you don\'t know.',
  'import.row.budget_invalid':
    '"{value}" is not a number from {min} to {max}. Use a plain number such as 50, with no $ sign or commas, or leave the cell empty if you don\'t know.',
  'import.row.budget_invalid.suggested': '"{value}" is not a plain number. Write it as {suggested}, with no $ sign or commas.',
  'import.row.transport_invalid': '"{value}" is not one of: {allowed}. Leave the cell empty if you don\'t know.',
  'import.row.list_uses_commas': '"{value}" is separated by commas. Separate the values with semicolons ({separator}) instead.',
  'import.row.list_empty':
    '"{value}" has no values between the semicolons. List the values separated by semicolons, or leave the cell empty if you don\'t know.',
  'import.row.device_invalid':
    '"{value}" is not one of: {allowed}. Separate several devices with semicolons, or leave the cell empty if you don\'t know.',
  'import.row.devices_none_mixed':
    '{none} cannot be combined with other devices. Write {none} alone if the student has none of these devices, or list only the devices they have.',
  'import.row.status_invalid':
    '"{value}" is not one of: {allowed}. Separate several with semicolons, or leave the cell empty if the student did not say.',
  'import.row.status_none':
    '{none} is not used in this column: it lists only what the student reported. Leave the cell empty if the student did not report any of these.',
  'import.notice.more_problems': 'Problems not shown here: {count}. Fix the ones above and choose the file again to see them.',

  // ── 导入成功 ──
  'import.notice.import_ok': 'Your imported list — it stays in this browser and is never uploaded.',
  'import.notice.student_rows': 'Students in the list: {count}',
  'import.notice.blank_rows_skipped': 'Blank rows skipped: {count}',
  'import.notice.missing_columns': 'Columns missing from your file (unknown for every student): {columns}',
  'import.page.ok.memory': "This list is kept only in this page's memory. It disappears when you reload or close the page.",
  'import.page.ok.remove': 'Remove this list',
  'import.page.ok.blank_caption': 'Empty cells by column (unknown values)',
  'import.page.ok.blank_col_column': 'Column',
  'import.page.ok.blank_col_count': 'Students with this column empty',
  'import.page.ok.blank_not_in_file': '(not in your file)',
  'import.page.ok.blank_suppressed': 'Not shown (to protect a group of fewer than {min} students)',
  'import.page.ok.blank_hidden': 'Counts of empty cells are not shown, because the list has fewer than {min} students.',
  'import.page.ok.no_breakdown':
    'Counts by answer, such as by grade or state, are not shown on this page. They will come with the reports.',
  'import.page.ok.not_available': 'The barrier summary and What-if for an imported list are not available yet.',
  'import.page.ok.small_list':
    'This list has fewer than {min} students. When reports on imported lists become available, they will show no numbers for groups smaller than {min} students, to help protect individual students.',
  'import.page.ok.missing_heading': 'What the list does not contain',
  'import.page.ok.missing.citizenship':
    'No citizenship or residency status. Requirements that depend on it will show as unknown for every student, not guessed.',
  'import.page.ok.missing.age': 'No exact age, only the age group. Requirements that need an exact age will show as unknown, not guessed.',
  'import.page.ok.missing.past_work':
    'No past work, skills or evidence. Skill requirements will show as unknown, requirements that ask for past work (a portfolio) will show as not met rather than unknown, and every preparation step will count as not done yet.',
} as const;

export type ImportMessageKey = keyof typeof IMPORT_MESSAGES;

/** 与 messages/catalog.ts 的 MessageValues 相同。 */
export type ImportMessageValues = Record<string, string | number>;

/** 是不是目录里的键。 */
export function isImportMessageKey(key: string): key is ImportMessageKey {
  return Object.prototype.hasOwnProperty.call(IMPORT_MESSAGES, key);
}
