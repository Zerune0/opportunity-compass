/**
 * /organizer/import，以及 /organizer、/organizer/barriers 上和导入的名单有关的全部英文文字（C1 的导入页与入口；
 * C2 的数据来源选择、导入名单上的 What-if 与障碍汇总、lib 问题代码的说明；C3 的机会盲点报告 /organizer/blind-spots
 * 与各页上去那里的链接）：一张平铺的模板表。
 * lib/joint 里已有的固定英文（标签、状态说明、假设、基线说明、障碍汇总的行名与说明）照示例页面的做法直接显示，不抄进这里。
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
    'Import an anonymous list of your students, then try support plans on it with the What-if and the barrier summary. The file is read in your browser and never uploaded.',
  'import.entry.organizer.heading': 'Organizer',
  'import.entry.organizer.intro':
    'This area is for people who run programs for students, such as teachers, counselors and community groups. Start by importing an anonymous list of your students: one row per student, with no names or other details that could identify anyone. The file is read in your browser and never uploaded.',
  'import.entry.barriers.meta_title': 'Barrier summary · Opportunity Compass',
  'import.entry.barriers.meta_description':
    'Barrier summary for your imported anonymous student list. Counts are shown in bands of 10.',
  'import.entry.barriers.heading': 'Barrier summary',

  // ── 导入页：页头 ──
  'import.page.meta_title': 'Import a student list · Opportunity Compass',
  'import.page.meta_description':
    'Import an anonymous list of your students, one row per student. The file is read in this browser and never uploaded.',
  'import.page.heading': 'Import an anonymous student list',
  'import.page.privacy.local':
    'Your file is read in this browser only and is never uploaded. A list that imports without problems is saved only in this browser on this device, so the reports can use it.',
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
    'The file box is cleared after each try, so you can fix your file and choose it again. A new file replaces your saved list only if it imports without problems.',
  'import.page.file.loaded': 'List loaded · Students: {count} · Imported on {date}',
  'import.page.file.replace': 'Replace file',

  // ── 导入页：结果区 ──
  'import.sr.result_region': 'Import result',
  'import.page.result.empty': 'No list imported yet.',
  'import.page.result.removed_heading': 'List removed',
  'import.page.result.removed': 'The list was removed from this browser.',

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
  'import.page.ok.remove': 'Remove this list',
  'import.page.ok.blank_caption': 'Empty cells by column (unknown values)',
  'import.page.ok.blank_col_column': 'Column',
  'import.page.ok.blank_col_count': 'Students with this column empty',
  'import.page.ok.blank_not_in_file': '(not in your file)',
  'import.page.ok.blank_hidden': 'Counts of empty cells are not shown, because the list has fewer than {min} students.',
  'import.page.ok.no_breakdown': 'Counts by answer, such as by grade or state, are not shown on this page.',
  'import.page.ok.small_list':
    'This list has fewer than {min} students. In the reports, every count shows 0 or "fewer than {min}". Only the size of the list is exact.',
  'import.page.ok.missing_heading': 'What the list does not contain',
  'import.page.ok.missing.citizenship':
    'No citizenship or residency status. Requirements that depend on it will show as unknown for every student, not guessed.',
  'import.page.ok.missing.age': 'No exact age, only the age group. Requirements that need an exact age will show as unknown, not guessed.',
  'import.page.ok.missing.past_work':
    'No past work, skills or evidence. Skill requirements will show as unknown, requirements that ask for past work (a portfolio) will show as not met rather than unknown, and every preparation step will count as not done yet.',

  // ── C2：保存在本机的名单（导入页与两份报告上的名单状态） ──
  'import.saved.checking': "Checking this browser's local data…",
  'import.saved.heading': 'Your saved list',
  'import.saved.imported_on': 'Imported on {date}',
  'import.saved.stored':
    'This list is saved only in this browser on this device, so the reports can use it. It is never uploaded, not synced to an account and not included in backups. Remove it here. It is also removed when you use "Delete everything" or replace your data with a backup file on the Your data page.',
  'import.saved.page_only':
    'This browser could not save the list. It is kept on this page only and disappears when you reload or close the page, and no list is saved for the reports to use.',
  'import.saved.unchanged': 'Your saved list, imported on {date}, was not changed.',
  'import.saved.reports_heading': 'Use this list',
  'import.saved.next.whatif': 'Plan support (What-if)',
  'import.saved.next.barriers': 'See barrier summary',
  'import.saved.panel_heading': 'Your imported list',
  'import.saved.none': 'No anonymous student list is saved in this browser yet.',
  'import.saved.summary': 'Imported on {date}. Students in the list: {count}.',
  'import.saved.local_only': 'It is saved only in this browser on this device and is never uploaded.',
  'import.saved.manage_link': 'Import a different list or remove this one',

  // ── C2：数据来源（演示模式下两份报告顶部） ──
  'import.source.legend': 'Students to use',
  'import.source.sample': 'Sample scenarios',
  'import.source.imported': 'My imported list',
  'import.source.hint': 'Sample scenarios use made-up students. My imported list uses the anonymous list saved in this browser.',

  // ── C2：小组人数保护 ──
  'import.band.zero': '0',
  'import.band.fewer_than': 'fewer than {min}',
  'import.band.range': '{low}–{high}',
  'import.band.usd_exact': '{usd}',
  'import.band.usd_range': '{low}–{high}',
  'import.protected.rule':
    'Counts of students and of (student, opportunity) pairs are shown in bands of {width}: 0, "fewer than {width}", {width}–{next}, and so on. Amounts worked out from those counts are shown as a range. This way a small group cannot be worked out by adding or subtracting numbers. Only the size of the list is exact. Near the edges, for example when a band reaches the size of the list, a small number can sometimes still be narrowed down. The list stays in your own browser.',
  'import.protected.all_suppressed':
    'This list has fewer than {min} students, so every count shows 0 or "fewer than {min}". Only the size of the list is exact.',
  'import.protected.per_query':
    'Each change to the step 1 settings is a new query. Numbers are protected within each query, but comparing two queries can still narrow down a small group. This list stays in your own browser and contains no names.',
  'import.report.computing': 'Computing…',

  // ── C2：第 1 步表单的通用文字 ──
  'import.form.choose': 'Choose…',
  'import.form.problem': 'Problem:',

  // ── C2：第 1 步 · 学生参加什么（自己的项目） ──
  'import.program.section_heading': 'What students would take part in',
  'import.program.section_intro':
    'Describe your own program, pick real opportunities from the catalog, or both. At least one is needed.',
  'import.program.include': 'Include your own program',
  'import.program.legend': 'Your program',
  'import.program.unverified':
    'Described by you and not verified by anyone. Results for it are only as accurate as what you enter here.',
  'import.program.assumed_none':
    'Anything this form does not ask about counts as no limit. That means no age, region, citizenship or student status rule, no deadline, and no preparation time or cost apart from the fee. If your program has any of these limits, the results will look better than they really are.',
  'import.program.title': 'Program name',
  'import.program.format': 'How students take part',
  'import.program.format.online': 'Online',
  'import.program.format.in_person': 'In person',
  'import.program.format.hybrid': 'Hybrid (partly online, partly in person)',
  'import.program.fee': 'Fee per student (US dollars, 0 if free)',
  'import.program.hours': 'Hours per week while it runs',
  'import.program.travel': 'Do students have to pay for their own travel?',
  'import.program.travel.yes': 'Yes',
  'import.program.travel.no': 'No',
  'import.program.city': 'City',
  'import.program.state': 'State or province',
  'import.program.place_hint': 'Fill in the city, the state, or both.',
  'import.program.devices': 'Devices students need',
  'import.program.devices.none': 'None: students need no device',
  'import.program.devices.some': 'These devices:',
  'import.program.grade_min': 'Lowest grade (optional)',
  'import.program.grade_max': 'Highest grade (optional)',
  'import.program.grade_hint':
    'Use the same numbers as the list: 9 = 9th grade, 13 to 16 = college years 1 to 4, 17 = graduate school. Leave both empty if any grade can take part.',

  // ── C2：第 1 步 · 目录里的真实机会 ──
  'import.catalog.legend': 'Real opportunities from the catalog (optional)',
  'import.catalog.unpublished':
    'Its fee or weekly hours are not published, so results for it will be "unknown" for every student. Nothing is guessed.',
  'import.catalog.empty': 'No catalog opportunities are available.',

  // ── C2：第 1 步 · 支持措施 ──
  'import.measure.heading': 'Support measures',
  'import.measure.intro':
    'Add the support you could offer: how many students it can serve and what it costs. Nothing is filled in for you.',
  'import.measure.none': 'No support measures yet. Without any, the results show only who can take part now.',
  'import.measure.add': 'Add a support measure',
  'import.measure.max': 'You can add up to {max} support measures.',
  'import.measure.item_heading': 'Support measure {number}',
  'import.measure.remove': 'Remove support measure {number}',
  'import.measure.name': 'Support measure {number}: {type}',
  'import.measure.type': 'Type of support',
  'import.measure.type.device': 'Device loan',
  'import.measure.type.transport_subsidy': 'Transport stipend',
  'import.measure.type.fee_waiver': 'Fee waiver',
  'import.measure.type.time_support': 'Time support',
  'import.measure.type.alternative_access': 'Alternative way to take part',
  'import.measure.type_hint.device': 'Lends a device. It removes a barrier only when a student is missing that device.',
  'import.measure.type_hint.transport_subsidy': 'Pays for transport, so students without a way to get there can attend in person.',
  'import.measure.type_hint.fee_waiver': "Covers the fee only, or each student's costs up to an amount.",
  'import.measure.type_hint.time_support': 'Gives each student extra hours per week, for example by excusing other duties.',
  'import.measure.type_hint.alternative_access':
    'Another way to take part, such as online places or a site closer to students. It removes transport barriers.',
  'import.measure.quantity': 'How many students it can serve',
  'import.measure.unlimited': 'No limit',
  'import.measure.unit_cost': 'Cost per student (US dollars)',
  'import.measure.fixed_cost': 'Fixed cost to run it (US dollars, optional)',
  'import.measure.device': 'Device lent',
  'import.measure.fee_mode': 'What it covers',
  'import.measure.fee_mode.fee_only': 'The fee only',
  'import.measure.fee_mode.amount': 'Up to an amount per student',
  'import.measure.fee_amount': 'Amount per student (US dollars)',
  'import.measure.transport_amount': 'Amount per student (US dollars, optional, for your reference only)',
  'import.measure.hours': 'Extra hours per week for each student',
  'import.measure.applies': 'Applies to',
  'import.measure.applies.all': 'Everything chosen above',
  'import.measure.applies.some': 'Only these:',
  'import.measure.label': 'Short name (optional)',

  // ── C2：第 1 步 · 预算与模式 ──
  'import.budget.label': 'Budget (US dollars)',
  'import.budget.hint': 'The most the plan may spend in total, 0 or more.',
  'import.whatif.mode_note':
    'The plan uses protected mode. Trade-off mode is not offered here, because an imported list has no support already given out that could be traded off.',
  'import.whatif.floors_note': 'Fairness floors are not offered for an imported list yet.',

  // ── C2：What-if（导入的名单）页头与步骤 ──
  'import.whatif.heading': 'What-if on your imported list',
  'import.whatif.aggregate': 'This page shows only counts. It never shows any row of your list.',
  'import.whatif.settings_not_saved':
    'The settings in step 1 are not saved. They stay while you move between this What-if and the barrier summary, and are reset when you reload or close the page.',
  'import.whatif.barriers_link': 'Barrier summary for your imported list',
  'import.whatif.steps_label': 'What-if steps',
  'import.whatif.step_state.completed': 'Completed',
  'import.whatif.step_state.upcoming': 'Not started',
  'import.whatif.step.settings': 'Settings',
  'import.whatif.step.results': 'Results',
  'import.whatif.step.compare': 'Comparison and assumptions',
  'import.whatif.step1_heading': 'Step 1 · Settings',
  'import.whatif.step2_heading': 'Step 2 · Results',
  'import.whatif.step3_heading': 'Step 3 · Comparison and assumptions',
  'import.whatif.settings_summary': 'Programs and opportunities: {opportunities} · Support measures: {measures} · Budget: {budget}',
  'import.whatif.edit_settings': 'Edit settings',
  'import.whatif.see_results': 'See results',
  'import.whatif.invalid': 'Some settings are missing or not valid, so nothing is computed yet.',
  'import.whatif.problem_count': 'Problems to fix: {count}. Each one is shown next to its field.',

  // ── C2：What-if 第 2 步 · 结果 ──
  'import.whatif.results_heading': 'Simulated results',
  'import.whatif.results_heading_note': '(they do not represent real-world impact)',
  'import.whatif.live': 'Solver status: {status}. Newly reachable: {g}. Lost: {l}. Net change: {n}.',
  'import.whatif.status': 'Solver status: {status} ({code})',
  'import.whatif.search_limit':
    'The search stopped early: it reached its limit before it could check every plan. This is the best plan it found, not a proven best plan.',
  'import.whatif.search_limit_greedy':
    'The plan shown comes from a simple rule (help the pairs that cost least first, within budget and places). It passed the same independent check, and it reaches more pairs than the search did before it stopped.',
  'import.whatif.size_warning':
    'This list and the opportunities you picked make {pairs} (student, opportunity) pairs. We have tested up to {tested}. The results may take long and may be further from the best plan.',
  'import.whatif.mode_line': 'Mode: {mode}.',
  'import.whatif.g': 'Newly reachable G',
  'import.whatif.g_hint': '(Student, opportunity) pairs that become reachable after the plan',
  'import.whatif.l': 'Lost L',
  'import.whatif.l_hint': 'Pairs reachable before but not after the plan',
  'import.whatif.n': 'Net change N',
  'import.whatif.n_hint': 'G compared with L (no exact number)',
  'import.whatif.net.no_change': 'No change',
  'import.whatif.net.gain_exceeds_loss': 'More gained than lost',
  'import.whatif.net.loss_exceeds_gain': 'More lost than gained',
  'import.whatif.net.unclear': 'Unclear from the ranges',
  'import.whatif.r0': 'Reachable before (pairs)',
  'import.whatif.r1': 'Reachable after the plan (pairs)',
  'import.whatif.total_cost': 'Total cost',
  'import.whatif.cost_value': '{total} (fixed {fixed} + per student {per_student})',
  'import.whatif.not_evaluated': '— (not evaluated)',
  'import.whatif.budget': 'Budget',
  'import.whatif.budget_value': '{budget}, remaining {remaining}',
  'import.whatif.selected_heading': 'Selected support measures and capacity use',
  'import.whatif.selected_none': 'The plan enables no support measures.',
  'import.whatif.selected_item': '{name}: students served {students}; subtotal {subtotal} (fixed {fixed} + per student {per_student})',
  'import.whatif.capacity_item': '{name}: used {used} of {capacity}',
  'import.whatif.capacity_unlimited': '{name}: no limit',
  'import.whatif.verification_passed': 'Independent verification: Passed',
  'import.whatif.verification_failed': 'Independent verification: Failed',
  'import.whatif.verification_intro':
    "A separate verifier recomputes and checks the plan without relying on the solver's own judgment.",
  'import.whatif.checks_summary': 'Check by check (checks: {count})',
  'import.whatif.check_passed': 'Passed · {label}',
  'import.whatif.check_failed': 'Failed · {label}',
  'import.whatif.withheld': 'Explanations not shown because they contain exact counts: {count}.',
  'import.whatif.uncovered_heading': 'Still not covered',
  'import.whatif.uncovered_pairs_label': '(Student, opportunity) pairs still not reachable after the plan',
  'import.whatif.uncovered_none_label': 'Students with no reachable opportunity after the plan',
  'import.whatif.uncovered_caption': 'Why pairs are still not covered',
  'import.whatif.uncovered_col.reason': 'Reason',
  'import.whatif.uncovered_kind.revoked': 'Support already given was taken back',
  'import.whatif.uncovered_kind.eligibility': 'Not eligible',
  'import.whatif.uncovered_kind.device': 'Still missing a device',
  'import.whatif.uncovered_kind.transport': 'Still missing transport',
  'import.whatif.uncovered_kind.cost': 'Still missing funding for costs',
  'import.whatif.uncovered_kind.time': 'Still missing time',
  'import.whatif.uncovered_kind.unknown': 'Not enough information to judge',
  'import.whatif.uncovered_cause': '{reason}: {cause}',
  'import.whatif.uncovered_note':
    'Counted in (student, opportunity) pairs. A pair can lack several things, so the rows can add up to more than the total.',

  // ── C2：What-if 第 3 步 · 对比与假设 ──
  'import.whatif.reference_heading': 'Comparison and assumptions (simulated)',
  'import.whatif.baselines_heading': 'Baseline comparison (simulated)',
  'import.whatif.baselines_intro':
    'Same list, same budget and capacity, same rules: one independent verifier checks the plan from each approach. The table shows only the numbers the verifier works out again. It does not show how many pairs each approach claims it can reach, because that number could reveal a small group of students. Counts are shown in bands and costs as ranges. Verified reachable pairs include pairs that were already reachable. New, lost and net change are relative to what was reachable before.',
  'import.whatif.baselines_none': 'No baseline comparison was run (see the notes below).',
  'import.whatif.baselines_withheld':
    "Notes not shown because they contain an approach's own counts, which could reveal a small group of students: {count}.",
  'import.whatif.baselines_too_large':
    'The comparison is not run for lists with more than {limit} (student, opportunity) pairs. This list has {pairs}.',
  'import.whatif.baselines_region': 'Baseline comparison table (scrolls horizontally)',
  'import.whatif.baselines_caption': 'Baseline comparison',
  'import.whatif.baseline_col.approach': 'Approach',
  'import.whatif.baseline_col.executable': 'Executable check',
  'import.whatif.baseline_col.verified': 'Verified reachable (pairs)',
  'import.whatif.baseline_col.g': 'New G',
  'import.whatif.baseline_col.cost': 'Cost',
  'import.whatif.baseline_col.repaired': 'After first-come-first-served truncation',
  'import.whatif.baseline_col.requirements': 'Meets organizer requirements',
  'import.whatif.passed': 'Passed',
  'import.whatif.failed': 'Failed',
  'import.whatif.not_executable': 'Not executable',
  'import.whatif.baseline_why_title': '{approach}: why it is not executable',
  'import.whatif.baseline_why': 'The independent verifier rejected this plan. Failed checks: {checks}.',
  'import.whatif.baseline_why_hidden': "The original plan's numbers are not shown, because they could not actually be carried out.",
  'import.whatif.coordination': 'Coordination: {text}',
  'import.whatif.repaired_net': 'net {n}',
  'import.whatif.details': 'Details',
  'import.whatif.repaired_title': '{approach}: after first-come-first-served truncation',
  'import.whatif.repaired_intro': 'When this plan is cut back to what actually fits, first come first served:',
  'import.whatif.repaired_values': 'Reachable {r1} · new {g} · lost {l} · net {n} · cost {cost}',
  'import.whatif.assumptions_heading': 'Assumptions and uncertainty',
  'import.whatif.solver_notes': 'Solver notes',

  // ── C2：两份报告共用 ──
  'import.report.pairs': 'Pairs',
  'import.report.read_why': 'Read why',

  // ── C2：障碍汇总（导入的名单） ──
  'import.barriers.heading': 'Barrier summary for your imported list',
  'import.barriers.back_link': 'Back to the What-if on your imported list',
  'import.barriers.aggregate':
    'This page shows only counts of (student, opportunity) pairs. It never shows any row of your list. The programs, opportunities and support measures are the ones chosen in step 1 of the What-if.',
  'import.barriers.no_settings':
    'Nothing to count yet: choose the programs or opportunities and the support measures in step 1 of the What-if. Those settings are not saved, so after a reload they need to be entered again.',
  'import.barriers.invalid_settings': 'The settings in step 1 of the What-if are not complete yet, so nothing is counted.',
  'import.barriers.step1_link': 'Go to step 1 of the What-if',
  'import.barriers.section_heading': 'Counts for your imported list',
  'import.barriers.totals':
    'Students in the list: {students}. Programs and opportunities: {opportunities}. (Student, opportunity) pairs: {pairs}. Evaluation date: {date}.',
  'import.barriers.reachable_now_total': 'Reachable now (pairs): {count}',
  'import.barriers.eligibility.region': 'Eligibility table (scrolls horizontally)',
  'import.barriers.eligibility.caption': 'Eligibility (pairs)',
  'import.barriers.eligibility.col_status': 'Eligibility',
  'import.barriers.eligibility.col_unresolved': 'With an unresolved barrier',
  'import.barriers.eligibility.col_could': 'Could become reachable with your support measures (upper bound)',
  'import.barriers.eligibility.col_cannot': 'Cannot become reachable with your support measures',
  'import.barriers.eligibility.col_why': 'Why not',
  'import.barriers.eligibility.why_title': '{status}: why your support measures cannot help',
  'import.barriers.detail.caption': 'Eligibility detail by requirement type (pairs)',
  'import.barriers.detail.col_type': 'Requirement type',
  'import.barriers.detail.col_not_eligible': 'Not eligible pairs that fail it',
  'import.barriers.detail.col_unknown': 'Unknown pairs that cannot confirm it',
  'import.barriers.barrier.region': 'Barrier table (scrolls horizontally)',
  'import.barriers.barrier.caption': 'Real-world barriers (pairs)',
  'import.barriers.barrier.col_barrier': 'Barrier',
  'import.barriers.barrier.col_affected': 'Affected pairs',
  'import.barriers.barrier.col_removable': 'A support measure you entered could remove it (upper bound)',
  'import.barriers.barrier.col_not_removable': 'Not removable by any support measure you entered',
  'import.barriers.reason.region': 'Reasons table (scrolls horizontally)',
  'import.barriers.reason.caption': 'Why barriers are not removable (pairs)',
  'import.barriers.reason.col_reason': 'Reason',
  'import.barriers.participation.region': 'Participation format table (scrolls horizontally)',
  'import.barriers.participation.caption': 'Participation format (pairs)',
  'import.barriers.participation.col_format': 'Format',
  'import.barriers.participation.col_transport_limited': 'Student transport limited or none',
  'import.barriers.participation.col_transport_missing': 'Student transport not recorded',
  'import.barriers.participation.col_internet': 'Home internet not listed in the profile',
  'import.barriers.participation.col_devices': 'Student devices not recorded',
  'import.barriers.participation.dash': 'A dash (—) means the column does not apply to that format.',
  'import.barriers.not_applicable': 'not applicable',
  'import.barriers.other.heading': 'Other demands on students',
  'import.barriers.team.caption': 'Team requirement (pairs)',
  'import.barriers.team.col': 'Team requirement',
  'import.barriers.materials.caption': 'Required application materials still to prepare (pairs)',
  'import.barriers.materials.col': 'Required items to prepare',
  'import.barriers.col_of_which_eligible': 'Of which eligible',
  'import.barriers.summary.caption': 'Summary (pairs)',
  'import.barriers.summary.col_count': 'Count',
  'import.barriers.summary.reachable': 'Reachable now (reachable does not mean admitted)',
  'import.barriers.summary.not_eligible': 'Not eligible',
  'import.barriers.summary.unknown': 'Reachability unknown (eligibility to confirm or information missing)',
  'import.barriers.summary.unresolved': 'With at least one unresolved barrier',
  'import.barriers.summary.resolved': 'With at least one barrier already resolved by support already given',
  'import.barriers.summary.could': 'Could become reachable with your support measures (upper bound)',
  'import.barriers.missing.caption': 'What is missing (pairs where reachability is unknown)',
  'import.barriers.missing.col': 'Kind of information',
  'import.barriers.caveats': 'Caveats',

  // ── C2：lib 的问题代码（自己的项目：lib/joint/organizer-program 的 PROGRAM_PROBLEM_CODES） ──
  'import.problem.program.title_missing': 'Enter a name for your program.',
  'import.problem.program.title_too_long': 'Use a name of up to {max_chars} characters.',
  'import.problem.program.format_missing': 'Choose how students take part.',
  'import.problem.program.format_invalid': 'Choose online, in person or hybrid.',
  'import.problem.program.fee_missing': 'Enter the fee per student. Enter 0 if it is free.',
  'import.problem.program.fee_invalid': 'Enter the fee as a number of US dollars, from 0 to {max}.',
  'import.problem.program.hours_missing': 'Enter the hours per week. Enter 0 if it takes no regular weekly time.',
  'import.problem.program.hours_invalid': 'Enter the hours per week as a number from 0 to {max}.',
  'import.problem.program.travel_missing': 'Say whether students have to pay for their own travel.',
  'import.problem.program.travel_with_online': 'An online program cannot require paid travel.',
  'import.problem.program.place_missing': 'For an in-person or hybrid program, fill in the city, the state, or both.',
  'import.problem.program.place_too_long': 'Use up to {max_chars} characters.',
  'import.problem.program.devices_missing': 'Choose the devices students need, or choose none.',
  'import.problem.program.device_invalid': '"{value}" is not a device on the list.',
  'import.problem.program.grade_invalid': 'Enter a whole number from {min} to {max}, or leave it empty.',
  'import.problem.program.grade_range_reversed': 'The lowest grade is higher than the highest grade.',
  'import.problem.program.too_few_in_scope':
    'Fewer than {min} students on your list fall within this program\'s grade range, so no results are shown for this setting. Widen the grade range, or leave it empty.',

  // ── C2：lib 的问题代码（措施：lib/organizer-import 的 MEASURE_PROBLEM_CODES） ──
  'import.problem.measure.type_missing': 'Choose the type of support.',
  'import.problem.measure.type_invalid': 'Choose one of the types on the list.',
  'import.problem.measure.quantity_missing': 'Enter how many students it can serve, or choose No limit.',
  'import.problem.measure.quantity_invalid': 'Enter a whole number from 0 to {max}.',
  'import.problem.measure.unit_cost_missing': 'Enter the cost per student. Enter 0 if it costs nothing per student.',
  'import.problem.measure.unit_cost_invalid': 'Enter the cost as a number of US dollars, from 0 to {max}.',
  'import.problem.measure.fixed_cost_invalid': 'Enter the fixed cost as a number of US dollars, from 0 to {max}, or leave it empty.',
  'import.problem.measure.amount_missing': 'Choose "The fee only", or enter an amount per student.',
  'import.problem.measure.amount_invalid': 'Enter an amount in US dollars, up to {max}. A fee waiver amount must be more than 0.',
  'import.problem.measure.hours_missing': 'Enter the extra hours per week.',
  'import.problem.measure.hours_invalid': 'Enter a number of hours more than 0 and up to {max}.',
  'import.problem.measure.device_missing': 'Choose the device lent.',
  'import.problem.measure.device_invalid': 'Choose one of the devices on the list.',
  'import.problem.measure.field_not_applicable': 'This field ({field}) does not apply to this type of support.',
  'import.problem.measure.opportunity_ids_empty': 'Choose at least one program or opportunity, or choose "Everything chosen above".',
  'import.problem.measure.opportunity_unknown': 'A chosen program or opportunity ({opportunity_id}) is no longer in this What-if.',
  'import.problem.measure.opportunity_duplicate': 'The same program or opportunity ({opportunity_id}) is chosen twice.',
  'import.problem.measure.label_too_long': 'Use a short name of up to {max_chars} characters.',

  // ── C2：lib 的问题代码（场景：lib/organizer-import 的 SCENARIO_PROBLEM_CODES） ──
  'import.problem.scenario.no_students': 'The saved list has no students. Import a list again.',
  'import.problem.scenario.too_many_students':
    'The saved list has {count} students, more than the {max} the reports can take. Import a smaller list.',
  'import.problem.scenario.saved_list_invalid':
    'Rows in the saved list that no longer pass the import checks: {rows}. The list cannot be used until you import it again.',
  'import.problem.scenario.evaluation_date_invalid': "This browser's date could not be read, so nothing can be evaluated. Reload the page.",
  'import.problem.scenario.no_opportunities': 'Include your own program, pick at least one catalog opportunity, or both.',
  'import.problem.scenario.opportunity_invalid': 'Program or opportunity number {index} could not be read. Remove it and choose again.',
  'import.problem.scenario.opportunity_duplicate': 'The same opportunity ({opportunity_id}) is chosen twice.',
  'import.problem.scenario.budget_missing': 'Enter a budget in US dollars. Enter 0 for no budget.',
  'import.problem.scenario.budget_invalid': 'Enter the budget as a number of US dollars, from 0 to {max}.',
  'import.problem.scenario.too_many_measures': 'Support measures: {count}. The most is {max}, so remove some.',
  'import.saved.reimport_link': 'Import the list again',

  // ── C2：lib 的说明代码（lib/joint/whatif-imported 的 IMPORTED_NOTE_CODES：假设、求解器说明、基线说明） ──
  'import.note.data_imported_list':
    'Students come from the anonymous list you imported. The support measures, costs, capacities and budget are the ones you entered. Results are simulated and do not represent real-world impact.',
  'import.note.opportunities_catalog':
    'Catalog opportunities in this What-if: {count}. They are real listings, used here with your imported list. Their organizers are not involved and offer none of these support measures.',
  'import.note.opportunities_organizer_program': 'Programs you described: {count}. You described them yourself, and nobody has verified them.',
  'import.note.opportunities_placeholder':
    'Placeholder opportunities: {count}. They are to be replaced with real opportunities that a person has verified.',
  'import.note.program_no_other_eligibility_limits':
    'For the program you described, anything the form did not ask about counts as no limit. Apart from the optional grade range, there is no age, region, citizenship or student status rule.',
  'import.note.program_no_deadline': 'The program you described has no deadline. Students can join at any time.',
  'import.note.program_no_prep': 'The program you described needs no preparation time and no preparation cost apart from the fee.',
  'import.note.solver_simulated_imported_list':
    'Simulated results based on an imported anonymous list. They do not represent real-world impact. Reachable only means no eligibility conflict and workable real-world conditions; reachable does not mean admitted.',
  'import.note.baselines_d_tie_this_list':
    'Baseline D (coordinated separate planners) tying with the joint solver is an expected possible outcome. A tie does not show that the joint solver has no value, nor that it has value; it is only what happens on this list.',
  'import.note.baselines_simulated_imported_list':
    'All results are simulated from the imported anonymous list and the measures entered. They do not represent real-world impact. Reachable does not mean admitted.',

  // ── C3：机会盲点报告（/organizer/blind-spots）与各页上去那里的链接 ──
  'import.blindspots.entry.link': 'Opportunity blind spots: places worth a closer look',
  'import.blindspots.entry.for_list': 'Opportunity blind spots compared with this list',
  'import.blindspots.meta_title': 'Opportunity blind spots · Opportunity Compass',
  'import.blindspots.meta_description':
    'Counts of the opportunities in this catalog that were checked on their official websites, by category, format and place. It lists leads to check, never conclusions.',
  'import.blindspots.heading': 'Opportunity blind spots',
  'import.blindspots.intro.leads': 'This page lists places that may be worth a closer look. They are leads to check, never conclusions.',
  'import.blindspots.intro.catalog_only':
    'The counts include only opportunities in this catalog that were checked on their official websites. If the catalog has nothing for a place, that does not mean the place has no opportunities.',
  'import.blindspots.intro.not_demand':
    "Your imported list shows your own students only. It does not show how much need there is in a place. This page does not use this site's sign-up numbers as a measure of need.",
  'import.blindspots.intro.deadline': 'Opportunities whose deadline has already passed are not counted.',
  'import.blindspots.intro.deadline_date': 'The counts are for {date}. Opportunities whose deadline was before that day are not counted.',
  'import.blindspots.list.none_hint':
    'Without a list, this page shows the catalog only. With a list, it also puts the places in your list next to the catalog counts.',
  'import.blindspots.based_on': 'Based on:',
  'import.blindspots.insufficient.heading': 'Not enough data to point to possible gaps',
  'import.blindspots.insufficient.body':
    'This page points to no possible gaps until the catalog has at least {min_total} counted opportunities.',
  'import.blindspots.insufficient.tables': 'The tables below still show the counts as they are.',
  'import.blindspots.findings.heading': 'Places worth a closer look',
  'import.blindspots.findings.intro': 'Each item is a lead to check, not a conclusion. Under each one is the data it is based on.',
  'import.blindspots.findings.none': 'Nothing stands out under the rules on this page. That does not mean there are no gaps.',

  // ── C3：发现（lib/blind-spots 的 FINDING_CODES） ──
  'import.blindspots.finding.category_without_online.title': '{category}: no online opportunities in the catalog',
  'import.blindspots.finding.category_without_online.counts':
    'In this category the catalog counts {total} opportunities: {in_person} in person, {hybrid} hybrid, 0 online and {unknown} with a format that is not known.',
  'import.blindspots.finding.category_without_online.unknown': 'An opportunity whose format is not known could still be online.',
  'import.blindspots.finding.category_without_online.hybrid':
    'Hybrid opportunities are not counted as online, because they need some time in person.',
  'import.blindspots.finding.category_without_online.check':
    'Worth checking: there may be online opportunities of this kind that the catalog does not list yet.',
  'import.blindspots.finding.us_states_few_local.title': 'US places with few or no in-person or hybrid opportunities in the catalog',
  'import.blindspots.finding.us_states_few_local.intro':
    'This looks at all {considered} US states, DC and territories. The codes are US postal codes.',
  'import.blindspots.finding.us_states_few_local.small_catalog':
    'In-person or hybrid opportunities with a US state in the catalog: {counted_local}, across {considered} places. Many places have none simply because the catalog is small.',
  'import.blindspots.finding.us_states_few_local.none': 'With none ({count}): {codes}.',
  'import.blindspots.finding.us_states_few_local.few': 'With {few_max} or fewer, but not none ({count}): {codes}.',
  'import.blindspots.finding.us_states_few_local.format_unknown':
    'With {few_max} or fewer, plus some opportunities whose format is not known and could be in person ({count}): {codes}.',
  'import.blindspots.finding.us_states_few_local.check':
    'Worth checking: there may be in-person programs in these places that the catalog does not list yet.',
  'import.blindspots.finding.roster_region_few_local.title': '{place}: few in-person or hybrid opportunities in the catalog',
  'import.blindspots.finding.roster_region_few_local.counts':
    'At least {min_group_size} of your students are here. In-person opportunities in the catalog here: {in_person}. Hybrid opportunities in the catalog here: {hybrid}.',
  'import.blindspots.finding.roster_region_few_local.side_by_side':
    'This only puts your list next to the catalog. Your list is not a measure of need here, and the catalog may be missing programs here.',

  // ── C3：依据（lib/blind-spots 的 BASIS_CODES） ──
  'import.blindspots.basis.catalog_counted':
    'Opportunities counted: {counted}. Each one was checked on its official website. At least {min_total} are needed before this page points to possible gaps.',
  'import.blindspots.basis.evaluation_date': 'Date used: {date}. Opportunities with a deadline before this day are not counted.',
  'import.blindspots.basis.catalog_excluded':
    'Opportunities in the catalog: {input_total}. Not counted: past their deadline {expired}; made-up examples {made_up}; not checked on their official websites {unverified_source}.',
  'import.blindspots.basis.category_formats':
    '{category} in the catalog: {total} in all. Online: {online}. In person: {in_person}. Hybrid: {hybrid}. Format not known: {unknown}.',
  'import.blindspots.basis.category_min_known_format':
    'A category is checked only when at least {min} of its opportunities have a known format.',
  'import.blindspots.basis.us_state_local_summary':
    'US states, DC and territories by in-person and hybrid opportunities in the catalog ({considered} places in all): none in {with_none}; {few_max} or fewer but not none in {with_few}; {few_max} or fewer plus some whose format is not known in {with_format_unknown}; more in {with_more}.',
  'import.blindspots.basis.region_local':
    '{place} in the catalog: {in_person} in person, {hybrid} hybrid and {format_unknown} with a format that is not known. Those with an unknown format are not counted as in person.',
  'import.blindspots.basis.us_state_unknown_local':
    'In the US with no state given: {in_person} in person, {hybrid} hybrid and {format_unknown} with a format that is not known. These could be in any state.',
  'import.blindspots.basis.location_unknown_local':
    'With no country given: {in_person} in person, {hybrid} hybrid and {format_unknown} with a format that is not known. These could be anywhere.',
  'import.blindspots.basis.online_region_requirements':
    'Online opportunities in the catalog: {no_region_requirement} with no place requirement, {region_limited} limited to certain places and {region_unclear} with a place rule that is not clear. Online opportunities are not counted as being in any place.',
  'import.blindspots.basis.region_online':
    'Online opportunities for {place}. With no place requirement: {no_region_requirement}. Open to this place: {includes_region}. Not open to it: {excludes_region}. Open to only part of it, or not clear: {partial_or_unclear}.',
  'import.blindspots.basis.few_local_max':
    'A place counts as having few when its number of in-person and hybrid opportunities in the catalog is {max} or less, including 0.',
  'import.blindspots.basis.roster_region_students':
    'Your list has {roster_total} students, and at least {min_group_size} of them are in {place}. Only places with at least {min_group_size} of your students are looked at. Your students are not a measure of need in that place.',

  // ── C3：不下结论（lib/blind-spots 的 NOT_CONCLUDED_CODES） ──
  'import.blindspots.not_concluded.heading': 'Where there is not enough data',
  'import.blindspots.not_concluded.intro': 'This page does not judge the items below. Each one says why.',
  'import.blindspots.not_concluded.catalog_too_small':
    'The whole catalog: opportunities counted {counted}, needed at least {min_total}. No possible gaps are pointed out until then.',
  'import.blindspots.not_concluded.category_too_small':
    '{category}: opportunities counted {total}, none of them online. With a known format: {known_format}; at least {min_known_format} are needed. So this page does not say it has no online opportunities.',
  'import.blindspots.not_concluded.roster_too_small':
    'Students in your list: {student_count}. Comparing places needs at least {min_group_size}, so no place is compared.',
  'import.blindspots.not_concluded.roster_other_places':
    'Places with fewer than {min_group_size} of your students, and students whose place is not known, are not listed one by one and are not compared. A place is also left out when listing it would let someone work out a small number of students.',
  'import.blindspots.not_concluded.us_local_too_few':
    'In-person and hybrid opportunities in the catalog with a US state: {counted_local}, needed at least {min_local}. So this page does not say whether any place has few in-person or hybrid opportunities.',

  // ── C3：名单的地区对照（lib/blind-spots 的 ROSTER_REGION_STATUSES） ──
  'import.blindspots.roster.heading': 'Your list by place',
  'import.blindspots.roster.intro':
    'This puts the places in your list next to the catalog counts, only to help you decide where to look. Your students are not a measure of need in any place.',
  'import.blindspots.roster.too_small':
    'Students in your list: {count}. A place-by-place comparison needs at least {min}, so this page does not compare places.',
  'import.blindspots.roster.listed_only':
    'Only places with at least {min} of your students are listed below. The number of students in each place is not shown.',
  'import.blindspots.roster.none_listed': 'No place is listed for your list.',
  'import.blindspots.roster.others_note':
    'Places with fewer than {min} of your students, and students whose place is not known, are not listed and are not compared. A place is also left out when listing it would let someone work out a small number of students.',
  'import.blindspots.roster.caption': 'Places in your list, next to the catalog',
  'import.blindspots.roster.region': 'Places in your list (scrolls horizontally)',
  'import.blindspots.roster.col_place': 'Place',
  'import.blindspots.roster.col_in_person': 'In person in the catalog',
  'import.blindspots.roster.col_hybrid': 'Hybrid in the catalog',
  'import.blindspots.roster.col_unknown': 'Format not known in the catalog',
  'import.blindspots.roster.col_status': 'What this page does',
  'import.blindspots.roster.status.flagged':
    'Few in-person or hybrid opportunities in the catalog here. Listed under "Places worth a closer look".',
  'import.blindspots.roster.status.not_flagged':
    'Not listed: the catalog has more than {max} in-person or hybrid opportunities here, or has opportunities here whose format is not known.',
  'import.blindspots.roster.status.catalog_insufficient': 'Not judged: the catalog does not have enough data yet.',
  'import.blindspots.roster.status.local_insufficient':
    'Not judged: the catalog has fewer than {min} in-person or hybrid opportunities with a US state, so this page does not judge in-person opportunities in any place.',

  // ── C3：地区的写法（州代码、国家代码原样，不翻译） ──
  'import.blindspots.place.us_state': '{state} (US)',
  'import.blindspots.place.country': '{country} (country)',

  // ── C3：目录分布表 ──
  'import.blindspots.catalog.heading': 'Counts in the catalog',
  'import.blindspots.catalog.as_listed':
    'These tables only show what the catalog lists now. A 0 means nothing is listed, not that nothing exists.',
  'import.blindspots.catalog.totals': 'Opportunities in the catalog: {input_total}. Counted here: {counted}.',
  'import.blindspots.catalog.col_count': 'Opportunities',
  'import.blindspots.format.caption': 'Counted opportunities by format',
  'import.blindspots.format.col': 'Format',
  'import.blindspots.format.online': 'Online',
  'import.blindspots.format.in_person': 'In person',
  'import.blindspots.format.hybrid': 'Hybrid',
  'import.blindspots.format.unknown': 'Format not known',
  'import.blindspots.format.total': 'All counted',
  'import.blindspots.category.caption': 'Counted opportunities by category and format',
  'import.blindspots.category.region': 'Category and format table (scrolls horizontally)',
  'import.blindspots.category.col': 'Category',
  'import.blindspots.category.col_all': 'All formats',
  'import.blindspots.places.caption': 'Counted in-person, hybrid and unknown-format opportunities by place',
  'import.blindspots.places.region': 'Place table (scrolls horizontally)',
  'import.blindspots.places.us_state_unknown': 'In the US, no state given',
  'import.blindspots.places.location_unknown': 'No country given',
  'import.blindspots.places.others_zero': 'Every other US state, DC and territory has 0 in every column. Places not shown: {count}.',
  'import.blindspots.places.all_zero': 'Every US state, DC and territory has 0 in every column. Places in all: {count}.',
  'import.blindspots.places.online_note': 'Online opportunities are not counted by place. The next table counts them by who may join.',
  'import.blindspots.online.caption': 'Counted online opportunities by place requirement',
  'import.blindspots.online.col': 'Place requirement',
  'import.blindspots.online.no_region_requirement': 'No place requirement',
  'import.blindspots.online.region_limited': 'Limited to certain places',
  'import.blindspots.online.region_unclear': 'Place rule not clear',
  'import.blindspots.excluded.caption': 'Opportunities in the catalog that are not counted',
  'import.blindspots.excluded.col': 'Reason',
  'import.blindspots.excluded.expired': 'Deadline before {date}',
  'import.blindspots.excluded.sample': 'Made-up example',
  'import.blindspots.excluded.unverified_source': 'Not checked on its official website',

  // ───────────── C6：主办方云端页（/organizer/cloud）与导入页上的入口链接 ─────────────
  'import.cloud.meta_title': 'Cloud summaries for organizers · Opportunity Compass',
  'import.cloud.meta_description':
    'Organizer accounts can save a grouped summary of an imported list (counts in bands of 10, no rows), share it with a team, and see monthly results that students chose to share.',
  'import.cloud.back_link': 'Back to importing a student list',
  'import.cloud.heading': 'Cloud summaries for organizers',
  'import.cloud.checking': 'Checking whether you are signed in…',
  'import.cloud.not_configured': 'Cloud saving is not set up on this site, so everything stays in this browser.',
  'import.cloud.import_link': 'Go to the import page',
  'import.cloud.signed_out':
    'Signing in with an organizer account lets you save a grouped summary of your list in the cloud, share it with your team, and see results that students chose to share each month. Without signing in, everything stays in this browser.',
  'import.cloud.sign_in_link': 'Sign in on the account page',
  'import.cloud.not_organizer':
    'This account does not have organizer access. Organizer access is given by the site team.',
  'import.cloud.leftover.heading': 'Summaries saved earlier',
  'import.cloud.leftover.intro':
    'These summaries were saved while this account had organizer access. You can delete them.',
  'import.cloud.account_error': 'Your account could not be read. Check your connection and try again.',
  'import.cloud.retry': 'Try again',
  'import.cloud.intro':
    'Your imported list stays in this browser. Here you can save grouped summaries of it, share them with a team, and see what students reported each month.',
  'import.cloud.cancel': 'Cancel',
  'import.cloud.save.heading': 'Save a summary of the list on this device',
  'import.cloud.save.no_list':
    'No anonymous student list is saved in this browser, so there is nothing to summarize yet.',
  'import.cloud.save.too_small':
    'This list has fewer than {min} students, so a summary of it cannot be saved: counts from so few students could point to one of them.',
  'import.cloud.save.cannot_build':
    'A summary of this list cannot be made, so nothing can be saved. Import the list again and try once more.',
  'import.cloud.save.what_heading': 'What will be saved',
  'import.cloud.save.what.students': 'Students in the list: {count}',
  'import.cloud.save.what.opportunities': 'Programs and opportunities: {count}',
  'import.cloud.save.what.pairs': '(Student, opportunity) pairs: {count}',
  'import.cloud.save.what.date': 'Evaluation date: {date}',
  'import.cloud.save.what.counts':
    '{count} grouped counts from the barrier summary, each only as a band of 10 (0, fewer than 10, 10–19 and so on)',
  'import.cloud.save.what.stays':
    'No rows and nothing written in the file are saved. The row-by-row list stays on this device.',
  'import.cloud.save.title_label': 'Title',
  'import.cloud.save.title_hint': 'Up to {max} characters.',
  'import.cloud.save.title_private':
    'Only you can see the title. Teammates you share the summary with see an automatic label instead (the evaluation date and the number of students). Do not type student names in it.',
  'import.cloud.save.team_label': 'Share with a team (optional)',
  'import.cloud.save.team_none': 'No team: only you can see it',
  'import.cloud.save.button': 'Save summary',
  'import.cloud.save.done': 'Saved "{title}". It is now under Saved summaries.',
  'import.cloud.save.error.limit_reached':
    'You already have {max} saved summaries, the most one account can keep. Delete one to save another.',
  'import.cloud.save.error.not_member':
    'You are not a member of the team you picked, so nothing was saved. Pick another team, or save it only for yourself.',
  'import.cloud.title.empty': 'Enter a title.',
  'import.cloud.title.too_long': 'The title is too long: use at most {max} characters.',
  'import.cloud.title.bad_characters':
    'The title needs at least 2 letters or digits, and cannot contain control or invisible characters.',
  'import.cloud.title.check': 'Check the title and try again.',
  'import.cloud.team_name.too_short': 'Enter a team name of at least {min} characters.',
  'import.cloud.team_name.too_long': 'The team name is too long: use at most {max} characters.',
  'import.cloud.team_name.bad_characters':
    'The team name needs at least 2 letters or digits, and cannot contain control or invisible characters.',
  'import.cloud.team_name.check': 'Check the team name and try again.',
  'import.cloud.list.heading': 'Saved summaries',
  'import.cloud.list.loading': 'Loading saved summaries…',
  'import.cloud.list.empty': 'No summaries are saved yet.',
  'import.cloud.list.saved_on': 'Saved on {date}',
  'import.cloud.list.auto_title': 'Shared summary · {date} · {students} students',
  'import.cloud.list.mine': 'Yours, not shared',
  'import.cloud.list.mine_shared': 'Yours, shared with {team}',
  'import.cloud.list.team': 'Saved by another member of {team}',
  'import.cloud.list.shared_unknown': 'Shared with one of your teams',
  'import.cloud.list.open': 'Open',
  'import.cloud.list.share_label': 'Team to share with',
  'import.cloud.list.share': 'Share',
  'import.cloud.list.unshare': 'Stop sharing',
  'import.cloud.list.no_teams': 'To share a summary, create or join a team below.',
  'import.cloud.list.delete': 'Delete',
  'import.cloud.list.delete_confirm': 'Delete "{title}"? This cannot be undone.',
  'import.cloud.list.delete_yes': 'Yes, delete it',
  'import.cloud.list.deleted': 'Deleted "{title}".',
  'import.cloud.list.shared': 'Shared "{title}" with {team}.',
  'import.cloud.list.unshared': 'Stopped sharing "{title}".',
  'import.cloud.open.heading': 'Simulated results: {title}',
  'import.cloud.open.heading_auto': 'Simulated results: shared summary · {date} · {students} students',
  'import.cloud.open.note':
    'These are simulated results worked out from an imported list. They are upper bounds, not outcomes: they do not show what happened to any student.',
  'import.cloud.open.loading': 'Loading the summary…',
  'import.cloud.open.cannot_display':
    'This summary cannot be displayed: it is not in the form this page expects. Its owner can still delete it.',
  'import.cloud.open.close': 'Close',
  'import.cloud.teams.heading': 'Teams',
  'import.cloud.teams.loading': 'Loading your teams…',
  'import.cloud.teams.none': 'You are not in a team yet.',
  'import.cloud.teams.create_label': 'New team name',
  'import.cloud.teams.name_warning':
    'Do not type student names or anything about a single student in the team name: every member can read it.',
  'import.cloud.teams.create': 'Create team',
  'import.cloud.teams.created': 'Created the team "{team}".',
  'import.cloud.teams.join_label': 'Join code',
  'import.cloud.teams.join_hint': "Ask the team's owner for the code.",
  'import.cloud.teams.join': 'Join team',
  'import.cloud.teams.joined': 'You joined the team.',
  'import.cloud.teams.role_owner': 'You are the owner.',
  'import.cloud.teams.role_member': 'You are a member.',
  'import.cloud.teams.member_count': 'Members: {count}',
  'import.cloud.teams.member': 'Member {n}, joined {date}',
  'import.cloud.teams.member_owner': 'Member {n}, joined {date} (owner)',
  'import.cloud.teams.member_you': 'Member {n}, joined {date} (you)',
  'import.cloud.teams.member_owner_you': 'Member {n}, joined {date} (owner, you)',
  'import.cloud.teams.show_code': 'Show join code',
  'import.cloud.teams.hide_code': 'Hide join code',
  'import.cloud.teams.code': 'Join code: {code}',
  'import.cloud.teams.code_hint':
    'Anyone with this code can join until you reset it. Give it only to people who should see the summaries shared with this team.',
  'import.cloud.teams.reset_code': 'Reset join code',
  'import.cloud.teams.code_reset': 'Made a new join code for "{team}". The old code no longer works.',
  'import.cloud.teams.leave_note':
    'A member who leaves also resets the join code, so the old code stops working for them too.',
  'import.cloud.teams.remove_note': 'Removing a member also resets the join code, so the old code stops working.',
  'import.cloud.teams.remove': 'Remove',
  'import.cloud.teams.remove_label': 'Remove: Member {n}, joined {date}',
  'import.cloud.teams.remove_confirm':
    'Remove Member {n} from "{team}"? Summaries they shared with this team stop being shared.',
  'import.cloud.teams.remove_yes': 'Yes, remove',
  'import.cloud.teams.removed': 'Removed Member {n} from "{team}". The join code was reset.',
  'import.cloud.teams.leave': 'Leave team',
  'import.cloud.teams.leave_confirm': 'Leave "{team}"? Your summaries shared with it stop being shared.',
  'import.cloud.teams.leave_yes': 'Yes, leave',
  'import.cloud.teams.left': 'You left "{team}".',
  'import.cloud.teams.delete': 'Delete team',
  'import.cloud.teams.delete_confirm':
    'Delete the team "{team}"? Its members lose access to the summaries shared with it; each summary stays with the person who saved it. This cannot be undone.',
  'import.cloud.teams.delete_yes': 'Yes, delete the team',
  'import.cloud.teams.deleted': 'Deleted the team "{team}".',
  'import.cloud.teams.list_changed':
    'The list of teams changed, so the question was closed and nothing was done. Check the list and try again.',
  'import.cloud.teams.error.limit_reached':
    'You are already in {max} teams, the most one account can be in. Leave or delete a team first.',
  'import.cloud.teams.error.join_not_found':
    "No team has this join code. Check it with the team's owner: a code stops working when the owner resets it.",
  'import.cloud.teams.error.member_gone': 'That person is no longer in the team. The page now shows the current lists.',
  'import.cloud.outcomes.heading': 'What students reported',
  'import.cloud.outcomes.label':
    'Reported by students themselves: not verified, and not evidence that any program caused these results.',
  'import.cloud.outcomes.disclaimer':
    'Self-reported counts are what students chose to record and share; they are not verified. Simulated counts come from sample students, sample opportunities or organizer demos and are not real outcomes. Applications are not admissions, and none of these numbers shows the impact of Opportunity Compass. Numbers based on fewer than 10 records are hidden.',
  'import.cloud.outcomes.loading': 'Loading the months with results…',
  'import.cloud.outcomes.none':
    'No month has results yet. Results appear only for a month that has ended and in which at least {min} students shared their results.',
  'import.cloud.outcomes.month_label': 'Month',
  'import.cloud.outcomes.show': 'Show results',
  'import.cloud.outcomes.month_loading': 'Loading results for {month}…',
  'import.cloud.outcomes.records': 'Students who shared results for {month}: {count}',
  'import.cloud.outcomes.all_hidden': 'Fewer than {min} students shared results for {month}, so no numbers are shown.',
  'import.cloud.outcomes.caption': 'Stages reached in {month}, by source',
  'import.cloud.outcomes.col_stage': 'Stage',
  'import.cloud.outcomes.col_self': 'Self-reported by students',
  'import.cloud.outcomes.col_simulated': 'Simulated (sample data, not real)',
  'import.cloud.outcomes.stage.discovered_new': 'Found an opportunity that was new to them',
  'import.cloud.outcomes.stage.understood_eligibility': 'Understood the eligibility rules',
  'import.cloud.outcomes.stage.prepared_materials': 'Finished application materials',
  'import.cloud.outcomes.stage.applied': 'Submitted an application (not an admission)',
  'import.cloud.outcomes.stage.participated': 'Took part',
  'import.cloud.outcomes.hidden': 'hidden: fewer than {min} students',
  'import.cloud.outcomes.cap_note':
    'Each number counts opportunities, not students, and one student counts at most {cap} in any row.',
  'import.cloud.outcomes.band_note':
    'Numbers are shown in ranges of {width} (0, 10–19 and so on). A number is also hidden when 1 to {max} of the students who shared did not report it. A month is worked out once, the first time someone looks after it ends, and does not change later. Only accounts created, and sharing turned on, before the month began are counted.',
  'import.cloud.error.not_signed_in': 'You are signed out. Sign in again on the account page, then try again.',
  'import.cloud.error.no_account':
    'This sign-in has no account on this site yet. Finish creating it on the account page.',
  'import.cloud.error.not_organizer': 'This account does not have organizer access, so this could not be done.',
  'import.cloud.error.invalid_input': 'Something in the form is not valid. Check it and try again.',
  'import.cloud.error.not_summary': 'The summary is not in the form the site accepts, so it was not saved.',
  'import.cloud.error.list_too_small': 'A list with fewer than {min} students cannot be saved.',
  'import.cloud.error.limit_reached': 'You have reached a limit for your account, so this could not be done.',
  'import.cloud.error.not_found':
    'It was not found: it may have been deleted, or you may no longer have access. The page now shows the current lists.',
  'import.cloud.error.not_member': 'You are not a member of that team.',
  'import.cloud.error.not_owner': "Only the team's owner can do this.",
  'import.cloud.error.team_full': 'This team already has {max} members, the most a team can have.',
  'import.cloud.error.already_member': 'You are already a member of this team.',
  'import.cloud.error.owner_cannot_leave': 'The owner cannot leave the team. Delete the team instead.',
  'import.cloud.error.bad_period': 'That month is not valid.',
  'import.cloud.error.period_not_closed': 'Results for a month appear only after the month has ended.',
  'import.cloud.error.error': 'Something went wrong while talking to the server. Check your connection and try again.',
  'import.cloud.error.bad_response': 'The server sent an answer this page cannot read, so nothing from it is shown.',
  'import.cloud.error.bad_response_write':
    'The server sent an answer this page cannot read, so it is not clear whether this was done. The page now shows the current lists.',
  'import.cloud.entry.link': 'Save a grouped summary of your list to the cloud (organizer accounts)',
} as const;

export type ImportMessageKey = keyof typeof IMPORT_MESSAGES;

/** 与 messages/catalog.ts 的 MessageValues 相同。 */
export type ImportMessageValues = Record<string, string | number>;

/** 是不是目录里的键。 */
export function isImportMessageKey(key: string): key is ImportMessageKey {
  return Object.prototype.hasOwnProperty.call(IMPORT_MESSAGES, key);
}
