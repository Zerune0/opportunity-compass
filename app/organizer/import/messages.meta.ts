/**
 * ./messages.en.ts 每个键的说明（给翻译用）：出现在哪里（where，中文短语）与示例参数（sample）。
 * 只给测试和 buildTranslationList 用；页面不要 import 本文件。
 * buildTranslationList() 按目录顺序列出每个键：{ code, en, params, where, sample }，
 * params 是从示例参数推出的「名字: 类型」清单（如 `row: number, column: string`），没有参数时为空字符串。
 */
import { IMPORT_MESSAGES, type ImportMessageKey } from './messages.en';

export interface ImportMessageMeta {
  /** 出现在哪里（中文短语）。 */
  where: string;
  /** 示例参数：每个占位符一个，类型与页面实际传入的一致。 */
  sample: Record<string, string | number>;
}

const PAGE = '导入页';
const ROW = `${PAGE}：逐行错误表的「Problem」栏`;
const REJECT = `${PAGE}：结果区，整份拒绝时标题下的说明`;
const GRADE_NAME = `${PAGE}：逐行错误「Problem」栏里建议的年级名称（填进 import.row.grade_invalid.suggested 的 {grade_name}）`;
const PROGRAM_PROBLEM = 'What-if 第 1 步：自己的项目表单里，控件旁边的问题';
const MEASURE_PROBLEM = 'What-if 第 1 步：措施表单里，控件旁边的问题';
const SCENARIO_PROBLEM = 'What-if 第 1 步：名单、项目与机会、措施条数或预算旁边的问题';
const NOTE = 'What-if（导入的名单）第 3 步：「假设与不确定性」列表开头的一条';
const BLIND = '盲区报告页';
const BLIND_INTRO = `${BLIND}：页头说明框`;
const FINDING = `${BLIND}：「Places worth a closer look」小节，一条发现`;
const BASIS = `${BLIND}：发现下面（与数据不足的框里）「Based on」列表的一条依据`;
const NOT_CONCLUDED = `${BLIND}：「Where there is not enough data」小节的一条`;
const ROSTER = `${BLIND}：「Your list by place」小节（名单的地区对照）`;
const ROSTER_STATUS = `${ROSTER}表：状态一列`;
const CATALOG = `${BLIND}：「Counts in the catalog」小节（目录分布表）`;
const DEVICES_ALLOWED = 'laptop, desktop, smartphone, tablet, webcam, home_internet';
const STATUS_ALLOWED =
  'middle_school_student, high_school_student, undergraduate, graduate_student, not_enrolled, first_generation, low_income, underrepresented_in_stem';

export const IMPORT_MESSAGE_META: Record<ImportMessageKey, ImportMessageMeta> = {
  'import.entry.demo_link': { where: 'Organizer What-if 页（演示模式）页头：去导入页的链接', sample: {} },
  'import.entry.import_link': { where: '正式模式的 /organizer 与 /organizer/barriers：去导入页的链接', sample: {} },
  'import.entry.back_to_organizer': { where: '导入页页头、正式模式的障碍汇总页：返回 /organizer 的链接', sample: {} },
  'import.entry.organizer.meta_title': { where: '正式模式的 /organizer：浏览器标签页标题（元数据）', sample: {} },
  'import.entry.organizer.meta_description': { where: '正式模式的 /organizer：页面描述（元数据，搜索结果里显示）', sample: {} },
  'import.entry.organizer.heading': { where: '正式模式的 /organizer：页面大标题', sample: {} },
  'import.entry.organizer.intro': { where: '正式模式的 /organizer：介绍段落', sample: {} },
  'import.entry.barriers.meta_title': { where: '正式模式的 /organizer/barriers：浏览器标签页标题（元数据）', sample: {} },
  'import.entry.barriers.meta_description': { where: '正式模式的 /organizer/barriers：页面描述（元数据）', sample: {} },
  'import.entry.barriers.heading': { where: '正式模式的 /organizer/barriers：页面大标题', sample: {} },

  'import.page.meta_title': { where: `${PAGE}：浏览器标签页标题（元数据）`, sample: {} },
  'import.page.meta_description': { where: `${PAGE}：页面描述（元数据）`, sample: {} },
  'import.page.heading': { where: `${PAGE}：页面大标题`, sample: {} },
  'import.page.privacy.local': { where: `${PAGE}：页头隐私说明框第一句（加粗）`, sample: {} },
  'import.page.privacy.no_identifiers': { where: `${PAGE}：页头隐私说明框，不许出现的识别信息`, sample: {} },
  'import.page.privacy.one_row': { where: `${PAGE}：页头隐私说明框，一行一名学生`, sample: {} },

  'import.page.template.heading': { where: `${PAGE}：「下载模板」小节标题`, sample: {} },
  'import.page.template.intro': { where: `${PAGE}：「下载模板」小节说明`, sample: {} },
  'import.page.template.download_empty': { where: `${PAGE}：下载空模板的按钮`, sample: {} },
  'import.page.template.download_example': { where: `${PAGE}：下载示例文件的按钮`, sample: { count: 12 } },
  'import.page.template.download_started': {
    where: `${PAGE}：点下载按钮后的状态提示（读屏会读出）`,
    sample: { file: 'opportunity-compass-roster-template.csv' },
  },
  'import.page.template.download_failed': { where: `${PAGE}：浏览器生成下载文件失败时的状态提示`, sample: {} },

  'import.page.columns.heading': { where: `${PAGE}：「每列填什么」小节标题`, sample: {} },
  'import.page.columns.intro': { where: `${PAGE}：「每列填什么」小节说明`, sample: {} },
  'import.page.columns.rule.empty': { where: `${PAGE}：「每列填什么」里加粗的规则：空 = 未知`, sample: {} },
  'import.page.columns.rule.zero': {
    where: `${PAGE}：「每列填什么」规则列表：0 与留空的区别`,
    sample: { budget: 'budget_usd', hours: 'hours_per_week' },
  },
  'import.page.columns.rule.devices_none': {
    where: `${PAGE}：「每列填什么」规则列表：devices 的 none 与留空`,
    sample: { none: 'none', devices: 'devices' },
  },
  'import.page.columns.rule.transport_none': {
    where: `${PAGE}：「每列填什么」规则列表：transport 的 none 与留空`,
    sample: { none: 'none', transport: 'transport' },
  },
  'import.page.columns.rule.status_empty': {
    where: `${PAGE}：「每列填什么」规则列表：自报身份没有 none`,
    sample: { status: 'self_reported_status', none: 'none' },
  },
  'import.page.columns.rule.lists': {
    where: `${PAGE}：「每列填什么」规则列表：多个值用分号分隔`,
    sample: { devices: 'devices', status: 'self_reported_status', separator: ';' },
  },
  'import.page.columns.allowed_label': { where: `${PAGE}：每列说明卡片里「允许的取值」前的标签`, sample: {} },
  'import.column.grade.help': { where: `${PAGE}：列说明卡片 grade 的说明`, sample: {} },
  'import.column.grade.allowed': { where: `${PAGE}：列说明卡片 grade 的允许取值`, sample: { min: 1, max: 17 } },
  'import.column.age_band.help': { where: `${PAGE}：列说明卡片 age_band 的说明`, sample: {} },
  'import.column.age_band.allowed': { where: `${PAGE}：列说明卡片 age_band 的允许取值`, sample: { values: 'under_13, 13_17, 18_plus' } },
  'import.column.country.help': { where: `${PAGE}：列说明卡片 country 的说明`, sample: {} },
  'import.column.country.allowed': { where: `${PAGE}：列说明卡片 country 的允许取值`, sample: {} },
  'import.column.state.help': { where: `${PAGE}：列说明卡片 state 的说明`, sample: { country: 'country' } },
  'import.column.state.allowed': {
    where: `${PAGE}：列说明卡片 state 的允许取值`,
    sample: { codes: 'DC, PR, GU, VI, AS, MP', max: 40 },
  },
  'import.column.hours_per_week.help': { where: `${PAGE}：列说明卡片 hours_per_week 的说明`, sample: {} },
  'import.column.hours_per_week.allowed': { where: `${PAGE}：列说明卡片 hours_per_week 的允许取值`, sample: { min: 0, max: 168 } },
  'import.column.budget_usd.help': { where: `${PAGE}：列说明卡片 budget_usd 的说明`, sample: {} },
  'import.column.budget_usd.allowed': { where: `${PAGE}：列说明卡片 budget_usd 的允许取值`, sample: { min: 0, max: 100000 } },
  'import.column.transport.help': { where: `${PAGE}：列说明卡片 transport 的说明`, sample: { none: 'none' } },
  'import.column.transport.allowed': { where: `${PAGE}：列说明卡片 transport 的允许取值`, sample: { values: 'reliable, limited, none' } },
  'import.column.devices.help': { where: `${PAGE}：列说明卡片 devices 的说明`, sample: { none: 'none' } },
  'import.column.devices.allowed': {
    where: `${PAGE}：列说明卡片 devices 的允许取值`,
    sample: { values: DEVICES_ALLOWED, separator: ';', none: 'none' },
  },
  'import.column.self_reported_status.help': { where: `${PAGE}：列说明卡片 self_reported_status 的说明`, sample: {} },
  'import.column.self_reported_status.allowed': {
    where: `${PAGE}：列说明卡片 self_reported_status 的允许取值`,
    sample: { values: STATUS_ALLOWED, separator: ';' },
  },

  'import.page.file.heading': { where: `${PAGE}：「选择文件」小节标题`, sample: {} },
  'import.page.file.label': { where: `${PAGE}：选文件控件的标签`, sample: {} },
  'import.page.file.hint': { where: `${PAGE}：选文件控件下的说明（上限）`, sample: { max_mb: 1, max_rows: 2000 } },
  'import.page.file.hint_again': {
    where: `${PAGE}：选文件控件下的说明（每次都会清空、可以再选同一个文件；新文件导入成功才替换保存的名单）`,
    sample: {},
  },
  'import.page.file.loaded': {
    where: `${PAGE}：名单载入后，选文件区收起成的一行（学生数、导入日期）`,
    sample: { count: 12, date: '2026-12-01' },
  },
  'import.page.file.replace': { where: `${PAGE}：选文件区收起时的按钮，点了重新打开选文件控件`, sample: {} },

  'import.sr.result_region': { where: '读屏标签：结果区域', sample: {} },
  'import.page.result.empty': { where: `${PAGE}：结果区，还没有导入任何名单时`, sample: {} },
  'import.page.result.removed_heading': { where: `${PAGE}：结果区标题，点了「Remove this list」之后`, sample: {} },
  'import.page.result.removed': { where: `${PAGE}：结果区说明，点了「Remove this list」之后`, sample: {} },

  'import.rejected.title': { where: `${PAGE}：结果区标题，整份拒绝或有行内错误（整份不导入）时`, sample: {} },
  'import.rejected.read_failed': { where: `${REJECT}：浏览器读不了文件`, sample: {} },
  'import.rejected.not_csv': { where: `${REJECT}：不是 .csv 文件`, sample: {} },
  'import.rejected.file_too_large': { where: `${REJECT}：文件太大`, sample: { max_mb: 1, max_rows: 2000 } },
  'import.rejected.not_utf8': { where: `${REJECT}：编码不是 UTF-8`, sample: {} },
  'import.rejected.unclosed_quote': { where: `${REJECT}：引号没闭合`, sample: { row: 14 } },
  'import.rejected.empty_file': { where: `${REJECT}：空文件`, sample: {} },
  'import.rejected.wrong_delimiter.semicolon': { where: `${REJECT}：用分号分隔`, sample: {} },
  'import.rejected.wrong_delimiter.tab': { where: `${REJECT}：用制表符分隔`, sample: {} },
  'import.rejected.too_many_columns': {
    where: `${REJECT}：表头一行的格子太多`,
    sample: { count: 512, max_columns: 100 },
  },
  'import.rejected.no_template_columns': {
    where: `${REJECT}：第一行没有任何模板列名`,
    sample: { columns: 'grade, age_band, country, state, hours_per_week, budget_usd, transport, devices, self_reported_status' },
  },
  'import.rejected.identifying_column.one': {
    where: `${REJECT}：有一列可能识别学生（第一句）`,
    sample: { column: '"student_name" (column B)' },
  },
  'import.rejected.identifying_column.many': {
    where: `${REJECT}：有几列可能识别学生（第一句）`,
    sample: { columns: '"First Name" (column C), "email" (column D)' },
  },
  'import.rejected.identifying_column.rule.one': { where: `${REJECT}：识别列（一列）时的第二句`, sample: {} },
  'import.rejected.identifying_column.rule.many': { where: `${REJECT}：识别列（几列）时的第二句`, sample: {} },
  'import.rejected.nothing_saved': { where: `${REJECT}：识别列时的最后一句`, sample: {} },
  'import.rejected.unknown_column.one': {
    where: `${REJECT}：有一列不在模板里（第一句）`,
    sample: { column: '"notes" (column J)' },
  },
  'import.rejected.unknown_column.many': {
    where: `${REJECT}：有几列不在模板里（第一句）`,
    sample: { columns: '"city" (column B), "hobby" (column C)' },
  },
  'import.rejected.unknown_column.rule.one': { where: `${REJECT}：模板外的列（一列）时的第二句`, sample: {} },
  'import.rejected.unknown_column.rule.many': { where: `${REJECT}：模板外的列（几列）时的第二句`, sample: {} },
  'import.rejected.unnamed_column.one': { where: `${REJECT}：一列有值但没有列名`, sample: { letter: 'B' } },
  'import.rejected.unnamed_column.many': { where: `${REJECT}：几列有值但没有列名`, sample: { letters: 'B, E' } },
  'import.rejected.duplicate_column': {
    where: `${REJECT}：同一列出现不止一次（每个重复的列一句）`,
    sample: { column: 'grade', letters: 'A, C' },
  },
  'import.rejected.no_student_rows': { where: `${REJECT}：有表头但没有学生行`, sample: {} },
  'import.rejected.too_many_rows': { where: `${REJECT}：学生行太多`, sample: { count: 2001, max_rows: 2000 } },
  'import.header_ref': {
    where: `${REJECT}：识别列 / 模板外的列说明里的列表项（原始表头 + 列字母；表头原样，不翻译）`,
    sample: { header: 'student_name', letter: 'B' },
  },

  'import.notice.row_errors_summary': {
    where: `${PAGE}：结果区，有行内错误时标题下的汇总`,
    sample: { problems: 12, rows: 7 },
  },
  'import.page.row_errors.nothing_imported': { where: `${PAGE}：结果区，有行内错误时的说明（整份没导入、行号的意思）`, sample: {} },
  'import.sr.problems_region': { where: '读屏标签：逐行错误表外层的横向滚动区域', sample: {} },
  'import.page.row_errors.caption': { where: `${PAGE}：逐行错误表的表题`, sample: {} },
  'import.page.row_errors.col_row': { where: `${PAGE}：逐行错误表的表头「Row」（表格里的行号）`, sample: {} },
  'import.page.row_errors.col_column': { where: `${PAGE}：逐行错误表的表头「Column」（模板列名）`, sample: {} },
  'import.page.row_errors.col_problem': { where: `${PAGE}：逐行错误表的表头「Problem」`, sample: {} },
  'import.page.row_errors.whole_row': { where: `${PAGE}：逐行错误表的「Column」栏，整行的问题（单元格个数不对）时`, sample: {} },
  'import.row.cell_count_mismatch': { where: `${ROW}：单元格个数和表头对不上`, sample: { actual: 8, expected: 9 } },
  'import.row.grade_invalid': { where: `${ROW}：grade 不合格（没有建议）`, sample: { value: 'K', min: 1, max: 17 } },
  'import.row.grade_invalid.suggested': {
    where: `${ROW}：grade 不合格（有建议的写法）`,
    sample: { value: '11th', min: 1, max: 17, suggested: 11, grade_name: '11th grade' },
  },
  'import.grade_name.1': { where: GRADE_NAME, sample: {} },
  'import.grade_name.2': { where: GRADE_NAME, sample: {} },
  'import.grade_name.3': { where: GRADE_NAME, sample: {} },
  'import.grade_name.4': { where: GRADE_NAME, sample: {} },
  'import.grade_name.5': { where: GRADE_NAME, sample: {} },
  'import.grade_name.6': { where: GRADE_NAME, sample: {} },
  'import.grade_name.7': { where: GRADE_NAME, sample: {} },
  'import.grade_name.8': { where: GRADE_NAME, sample: {} },
  'import.grade_name.9': { where: GRADE_NAME, sample: {} },
  'import.grade_name.10': { where: GRADE_NAME, sample: {} },
  'import.grade_name.11': { where: GRADE_NAME, sample: {} },
  'import.grade_name.12': { where: GRADE_NAME, sample: {} },
  'import.row.age_band_invalid': {
    where: `${ROW}：age_band 不合格（没有建议）`,
    sample: { value: 'teen', allowed: 'under_13, 13_17, 18_plus' },
  },
  'import.row.age_band_invalid.suggested': {
    where: `${ROW}：age_band 不合格（有建议的写法）`,
    sample: { value: '13-17', allowed: 'under_13, 13_17, 18_plus', suggested: '13_17' },
  },
  'import.row.country_invalid': { where: `${ROW}：country 不合格（没有建议）`, sample: { value: 'Mexico' } },
  'import.row.country_invalid.suggested': { where: `${ROW}：country 不合格（有建议的写法）`, sample: { value: 'USA', suggested: 'US' } },
  'import.row.country_not_iso': {
    where: `${ROW}：country 是两个字母但不是 ISO 代码（UK → GB）`,
    sample: { value: 'UK', suggested: 'GB' },
  },
  'import.row.state_without_country': { where: `${ROW}：填了 state 但 country 为空`, sample: {} },
  'import.row.state_placeholder': { where: `${ROW}：state 填了 n/a、unknown 之类的占位词`, sample: { value: 'N/A' } },
  'import.row.state_us_code_in_canada': {
    where: `${ROW}：country 是 CA，state 却是美国州代码（参数 country 填的是列名 country，不翻译）`,
    sample: { value: 'WA', country: 'country' },
  },
  'import.row.state_us_name': { where: `${ROW}：美国的州写成全称`, sample: { value: 'California', code: 'CA' } },
  'import.row.state_us_invalid': { where: `${ROW}：美国的州代码不对`, sample: { value: 'ZZ' } },
  'import.row.state_invalid': { where: `${ROW}：非美国的州 / 省名称不合格`, sample: { value: '12345', max: 40 } },
  'import.row.hours_invalid': { where: `${ROW}：hours_per_week 不合格（没有建议）`, sample: { value: 'ten', min: 0, max: 168 } },
  'import.row.hours_invalid.suggested': {
    where: `${ROW}：hours_per_week 不合格（有建议的写法）`,
    sample: { value: '10 hrs', suggested: '10' },
  },
  'import.row.budget_invalid': { where: `${ROW}：budget_usd 不合格（没有建议）`, sample: { value: 'lots', min: 0, max: 100000 } },
  'import.row.budget_invalid.suggested': {
    where: `${ROW}：budget_usd 不合格（有建议的写法）`,
    sample: { value: '$1,200', suggested: '1200' },
  },
  'import.row.transport_invalid': {
    where: `${ROW}：transport 不合格`,
    sample: { value: 'bus', allowed: 'reliable, limited, none' },
  },
  'import.row.list_uses_commas': {
    where: `${ROW}：多值列用了逗号分隔`,
    sample: { value: 'laptop, tablet', separator: ';' },
  },
  'import.row.list_empty': { where: `${ROW}：多值列只有分号`, sample: { value: '; ;' } },
  'import.row.device_invalid': {
    where: `${ROW}：devices 里有不认识的设备`,
    sample: { value: 'phone', allowed: `${DEVICES_ALLOWED}, none` },
  },
  'import.row.devices_none_mixed': { where: `${ROW}：devices 里 none 和设备混写`, sample: { none: 'none' } },
  'import.row.status_invalid': {
    where: `${ROW}：self_reported_status 里有不认识的身份`,
    sample: { value: 'poor', allowed: STATUS_ALLOWED },
  },
  'import.row.status_none': { where: `${ROW}：self_reported_status 写了 none`, sample: { none: 'none' } },
  'import.notice.more_problems': { where: `${PAGE}：逐行错误表下方，超过 200 条时没列出的条数`, sample: { count: 38 } },

  'import.notice.import_ok': { where: `${PAGE}：结果区标题，导入成功时`, sample: {} },
  'import.notice.student_rows': { where: `${PAGE}：导入成功后的提示列表：学生数`, sample: { count: 12 } },
  'import.notice.blank_rows_skipped': { where: `${PAGE}：导入成功后的提示列表：跳过的空行数`, sample: { count: 2 } },
  'import.notice.missing_columns': {
    where: `${PAGE}：导入成功后的提示列表：文件里没有的模板列`,
    sample: { columns: 'transport, devices' },
  },
  'import.page.ok.remove': { where: `${PAGE}：导入成功后（或保存的名单）下方，清除名单的按钮`, sample: {} },
  'import.page.ok.blank_caption': { where: `${PAGE}：导入成功后，每列留空数表的表题`, sample: {} },
  'import.page.ok.blank_col_column': { where: `${PAGE}：每列留空数表的表头「Column」`, sample: {} },
  'import.page.ok.blank_col_count': { where: `${PAGE}：每列留空数表的表头（这一列留空的学生数）`, sample: {} },
  'import.page.ok.blank_not_in_file': { where: `${PAGE}：每列留空数表里，文件没有这一列时列名后的标注`, sample: {} },
  'import.page.ok.blank_hidden': { where: `${PAGE}：名单少于 10 名学生时，代替每列留空数表的一句话`, sample: { min: 10 } },
  'import.page.ok.no_breakdown': { where: `${PAGE}：每列留空数表下方，这一页不按取值分组`, sample: {} },
  'import.page.ok.small_list': {
    where: `${PAGE}：名单少于 10 名学生时的说明（报告里每个计数都是 0 或 fewer than 10，只有名单的大小是确切的）`,
    sample: { min: 10 },
  },
  'import.page.ok.missing_heading': { where: `${PAGE}：导入成功后，「名单里没有什么」小标题`, sample: {} },
  'import.page.ok.missing.citizenship': { where: `${PAGE}：「名单里没有什么」列表：国籍 / 居留身份`, sample: {} },
  'import.page.ok.missing.age': { where: `${PAGE}：「名单里没有什么」列表：具体年龄`, sample: {} },
  'import.page.ok.missing.past_work': { where: `${PAGE}：「名单里没有什么」列表：过往作品与技能`, sample: {} },

  // ── C2 ──
  'import.saved.checking': { where: '导入页与两份报告的名单状态：挂载后读本机数据之前的一行提示', sample: {} },
  'import.saved.heading': { where: `${PAGE}：结果区标题，打开页面时本机已保存了名单`, sample: {} },
  'import.saved.imported_on': { where: `${PAGE}：保存的名单下的提示列表：导入日期`, sample: { date: '2026-12-01' } },
  'import.saved.stored': {
    where: `${PAGE}：名单已保存时的说明（只在本机、不上传不同步不进备份；在这里删，或在 Your data 页「Delete everything」、用备份文件替换数据时一起删掉）`,
    sample: {},
  },
  'import.saved.page_only': { where: `${PAGE}：导入成功但浏览器存不下时的说明（只留在这一页）`, sample: {} },
  'import.saved.unchanged': { where: `${PAGE}：新文件没导入成功时，说明原来保存的名单没变`, sample: { date: '2026-12-01' } },
  'import.saved.reports_heading': { where: `${PAGE}：名单已保存时，去两份报告的链接上方的小标题`, sample: {} },
  'import.saved.next.whatif': { where: `${PAGE}：名单载入后结果区顶部的主要下一步：去导入名单上的 What-if 的链接`, sample: {} },
  'import.saved.next.barriers': { where: `${PAGE}：名单载入后结果区顶部的下一步：去导入名单上的障碍汇总的链接`, sample: {} },
  'import.saved.panel_heading': { where: '两份报告（导入的名单）：名单状态小节的标题', sample: {} },
  'import.saved.none': { where: '两份报告（导入的名单）：本机没有保存名单时的说明', sample: {} },
  'import.saved.summary': { where: '两份报告（导入的名单）：名单状态（导入日期、学生数）', sample: { date: '2026-12-01', count: 50 } },
  'import.saved.local_only': { where: '两份报告（导入的名单）：名单只存在本机的说明', sample: {} },
  'import.saved.manage_link': { where: '两份报告（导入的名单）：已有名单时去导入页（换一份或删掉）的链接', sample: {} },

  'import.source.legend': { where: '演示模式的两份报告顶部：数据来源选择的组标题', sample: {} },
  'import.source.sample': { where: '数据来源选择：示例场景（单选项）', sample: {} },
  'import.source.imported': { where: '数据来源选择：我导入的名单（单选项）', sample: {} },
  'import.source.hint': { where: '数据来源选择下方的说明', sample: {} },

  'import.band.zero': { where: '导入名单的所有页面：计数为 0 时的写法', sample: {} },
  'import.band.fewer_than': { where: '导入名单的所有页面：计数是 1–9 时的写法（min 是档宽 10）', sample: { min: 10 } },
  'import.band.range': { where: '导入名单的所有页面：计数不少于 10 时的档位（如 20–29）', sample: { low: 20, high: 29 } },
  'import.band.usd_exact': { where: '导入名单的所有页面：不涉及计数、确切的金额（已带 $）', sample: { usd: '$100' } },
  'import.band.usd_range': { where: '导入名单的所有页面：由计数算出来的金额范围（已带 $）', sample: { low: '$250', high: '$475' } },
  'import.protected.rule': {
    where: '导入名单的所有页面：说明计数按 10 一档显示、金额给范围、这样加减算不出小组、只有名单大小是确切的',
    sample: { width: 10, next: 19 },
  },
  'import.protected.all_suppressed': {
    where: '两份报告（导入的名单）：名单少于 10 人、每个计数都是 0 或 fewer than 10 时的说明',
    sample: { min: 10 },
  },
  'import.protected.per_query': {
    where: '两份报告（导入的名单）：说明每次改第 1 步的设置都是一次新的查询、两次查询相比仍可能缩小到小组',
    sample: {},
  },
  'import.report.computing': { where: '两份报告（导入的名单）：计算期间显示的状态（读屏会读出）', sample: {} },

  'import.form.choose': { where: 'What-if 第 1 步：下拉框里还没选时的第一项', sample: {} },
  'import.form.problem': { where: 'What-if 第 1 步：每条问题前面加粗的标签（不只靠颜色表示出错）', sample: {} },

  'import.program.section_heading': { where: 'What-if 第 1 步：「学生参加什么」组标题', sample: {} },
  'import.program.section_intro': { where: 'What-if 第 1 步：「学生参加什么」的说明', sample: {} },
  'import.program.include': { where: 'What-if 第 1 步：「加入自己的项目」复选框', sample: {} },
  'import.program.legend': { where: 'What-if 第 1 步：主办方自己的项目的表单组标题；措施「适用于」里代表这个项目的复选框', sample: {} },
  'import.program.unverified': { where: 'What-if 第 1 步：自己的项目由主办方描述、未核实的说明', sample: {} },
  'import.program.assumed_none': {
    where: 'What-if 第 1 步：自己的项目表单上，表单没问到的条件都按「没有」算、结果可能偏乐观的说明',
    sample: {},
  },
  'import.program.title': { where: '自己的项目表单：项目名称', sample: {} },
  'import.program.format': { where: '自己的项目表单：参与方式（单选组标题）', sample: {} },
  'import.program.format.online': { where: '自己的项目表单：参与方式选项（线上）', sample: {} },
  'import.program.format.in_person': { where: '自己的项目表单：参与方式选项（线下）', sample: {} },
  'import.program.format.hybrid': { where: '自己的项目表单：参与方式选项（混合）', sample: {} },
  'import.program.fee': { where: '自己的项目表单：每名学生的费用', sample: {} },
  'import.program.hours': { where: '自己的项目表单：每周小时数', sample: {} },
  'import.program.travel': { where: '自己的项目表单：是否需要自费差旅（单选组标题，线下 / 混合才问）', sample: {} },
  'import.program.travel.yes': { where: '自己的项目表单：差旅选项（是）', sample: {} },
  'import.program.travel.no': { where: '自己的项目表单：差旅选项（否）', sample: {} },
  'import.program.city': { where: '自己的项目表单：城市', sample: {} },
  'import.program.state': { where: '自己的项目表单：州 / 省', sample: {} },
  'import.program.place_hint': { where: '自己的项目表单：城市与州至少填一个的提示', sample: {} },
  'import.program.devices': { where: '自己的项目表单：需要的设备（单选组标题）', sample: {} },
  'import.program.devices.none': { where: '自己的项目表单：设备选项（明确不需要任何设备）', sample: {} },
  'import.program.devices.some': { where: '自己的项目表单：设备选项（需要下面勾选的设备；设备名是机器值，不翻译）', sample: {} },
  'import.program.grade_min': { where: '自己的项目表单：最低年级（可选）', sample: {} },
  'import.program.grade_max': { where: '自己的项目表单：最高年级（可选）', sample: {} },
  'import.program.grade_hint': { where: '自己的项目表单：年级数字的写法', sample: {} },

  'import.catalog.legend': { where: 'What-if 第 1 步：目录里的真实机会（复选框组标题）', sample: {} },
  'import.catalog.unpublished': { where: 'What-if 第 1 步：勾选了没公布费用或每周小时的目录机会时的说明', sample: {} },
  'import.catalog.empty': { where: 'What-if 第 1 步：目录里没有可选的机会时', sample: {} },

  'import.measure.heading': { where: 'What-if 第 1 步：支持措施小节标题', sample: {} },
  'import.measure.intro': { where: 'What-if 第 1 步：支持措施小节的说明', sample: {} },
  'import.measure.none': { where: 'What-if 第 1 步：还没有任何措施时', sample: {} },
  'import.measure.add': { where: 'What-if 第 1 步：添加一项措施的按钮', sample: {} },
  'import.measure.max': { where: 'What-if 第 1 步：措施达到上限时的说明', sample: { max: 30 } },
  'import.measure.item_heading': { where: 'What-if 第 1 步：每项措施的表单组标题', sample: { number: 1 } },
  'import.measure.remove': { where: 'What-if 第 1 步：删除某项措施的按钮', sample: { number: 1 } },
  'import.measure.name': {
    where: 'What-if 结果：没写名称的措施的显示名（type 是措施类型的显示名，如 Device loan）',
    sample: { number: 1, type: 'Device loan' },
  },
  'import.measure.type': { where: '措施表单：措施类型（下拉框）', sample: {} },
  'import.measure.type.device': { where: '措施类型：借设备', sample: {} },
  'import.measure.type.transport_subsidy': { where: '措施类型：交通补助', sample: {} },
  'import.measure.type.fee_waiver': { where: '措施类型：费用减免', sample: {} },
  'import.measure.type.time_support': { where: '措施类型：时间支持', sample: {} },
  'import.measure.type.alternative_access': { where: '措施类型：替代参与方式', sample: {} },
  'import.measure.type_hint.device': { where: '措施表单：选了借设备时类型下方的说明', sample: {} },
  'import.measure.type_hint.transport_subsidy': { where: '措施表单：选了交通补助时类型下方的说明', sample: {} },
  'import.measure.type_hint.fee_waiver': { where: '措施表单：选了费用减免时类型下方的说明', sample: {} },
  'import.measure.type_hint.time_support': { where: '措施表单：选了时间支持时类型下方的说明', sample: {} },
  'import.measure.type_hint.alternative_access': { where: '措施表单：选了替代参与方式时类型下方的说明', sample: {} },
  'import.measure.quantity': { where: '措施表单：名额（能服务多少名学生）', sample: {} },
  'import.measure.unlimited': { where: '措施表单：名额不限的复选框', sample: {} },
  'import.measure.unit_cost': { where: '措施表单：每名学生的成本', sample: {} },
  'import.measure.fixed_cost': { where: '措施表单：固定成本（可选）', sample: {} },
  'import.measure.device': { where: '措施表单：借出的设备（下拉框，设备名是机器值）', sample: {} },
  'import.measure.fee_mode': { where: '措施表单：费用减免覆盖什么（单选组标题）', sample: {} },
  'import.measure.fee_mode.fee_only': { where: '措施表单：费用减免选项（只免报名费）', sample: {} },
  'import.measure.fee_mode.amount': { where: '措施表单：费用减免选项（每人最多抵一个金额）', sample: {} },
  'import.measure.fee_amount': { where: '措施表单：费用减免的每人金额', sample: {} },
  'import.measure.transport_amount': { where: '措施表单：交通补助的每人金额（可选，只作参考）', sample: {} },
  'import.measure.hours': { where: '措施表单：时间支持每周给每名学生增加的小时', sample: {} },
  'import.measure.applies': { where: '措施表单：适用于哪些项目与机会（单选组标题）', sample: {} },
  'import.measure.applies.all': { where: '措施表单：适用范围选项（第 1 步选的全部）', sample: {} },
  'import.measure.applies.some': { where: '措施表单：适用范围选项（只对下面勾选的）', sample: {} },
  'import.measure.label': { where: '措施表单：名称（可选，主办方自己的文字）', sample: {} },

  'import.budget.label': { where: 'What-if 第 1 步：预算', sample: {} },
  'import.budget.hint': { where: 'What-if 第 1 步：预算下方的说明', sample: {} },
  'import.whatif.mode_note': { where: 'What-if 第 1 步：只用保护模式的说明', sample: {} },
  'import.whatif.floors_note': { where: 'What-if 第 1 步：导入的名单还不提供公平底线的说明', sample: {} },

  'import.whatif.heading': { where: '演示模式的 What-if（导入的名单）：页面大标题；正式模式下是小标题', sample: {} },
  'import.whatif.aggregate': { where: 'What-if（导入的名单）：页头说明框，只显示计数、不显示名单里的任何一行', sample: {} },
  'import.whatif.settings_not_saved': { where: 'What-if（导入的名单）：页头说明框，第 1 步的设置不保存', sample: {} },
  'import.whatif.barriers_link': { where: 'What-if（导入的名单）：去障碍汇总（导入的名单）的链接', sample: {} },
  'import.whatif.steps_label': { where: '读屏标签：What-if（导入的名单）的步骤导航', sample: {} },
  'import.whatif.step_state.completed': { where: '读屏文字：What-if 步骤条上做过的步骤，跟在步骤名后的括号里', sample: {} },
  'import.whatif.step_state.upcoming': { where: '读屏文字：What-if 步骤条上还没开始（不能点）的步骤，跟在步骤名后的括号里', sample: {} },
  'import.whatif.step.settings': { where: 'What-if（导入的名单）：步骤导航与按钮「设置」', sample: {} },
  'import.whatif.step.results': { where: 'What-if（导入的名单）：步骤导航与按钮「结果」', sample: {} },
  'import.whatif.step.compare': { where: 'What-if（导入的名单）：步骤导航与按钮「对比与假设」', sample: {} },
  'import.whatif.step1_heading': { where: 'What-if（导入的名单）：第 1 步的小标题', sample: {} },
  'import.whatif.step2_heading': { where: 'What-if（导入的名单）：第 2 步的小标题', sample: {} },
  'import.whatif.step3_heading': { where: 'What-if（导入的名单）：第 3 步的小标题', sample: {} },
  'import.whatif.settings_summary': {
    where: 'What-if（导入的名单）第 2、3 步：设置摘要（项目与机会数、措施数、预算）',
    sample: { opportunities: 2, measures: 1, budget: '$1000' },
  },
  'import.whatif.edit_settings': { where: 'What-if（导入的名单）第 2、3 步：回到设置的按钮', sample: {} },
  'import.whatif.see_results': { where: 'What-if（导入的名单）第 1 步：看结果的按钮', sample: {} },
  'import.whatif.invalid': { where: 'What-if（导入的名单）：设置没填完或不合格、什么都不计算时', sample: {} },
  'import.whatif.problem_count': { where: 'What-if（导入的名单）第 1 步：点了看结果但设置有问题时的问题条数', sample: { count: 3 } },

  'import.whatif.results_heading': { where: 'What-if（导入的名单）第 2 步：结果小标题（模拟结果）', sample: {} },
  'import.whatif.results_heading_note': { where: 'What-if（导入的名单）第 2 步：结果小标题后的括注', sample: {} },
  'import.whatif.live': {
    where: '读屏播报：求解状态与三个数（G、L、N；数字、「—」或「Too few to show」）',
    sample: { status: 'Optimal plan found', g: '12', l: '0', n: '+12' },
  },
  'import.whatif.status': {
    where: 'What-if（导入的名单）第 2 步：求解状态（status 是 lib 的状态名，code 是状态代码，不翻译）',
    sample: { status: 'Optimal plan found', code: 'OPTIMAL' },
  },
  'import.whatif.search_limit': {
    where: 'What-if（导入的名单）第 2 步：求解器达到搜索上限时的醒目说明（没有证明最优）',
    sample: {},
  },
  'import.whatif.search_limit_greedy': {
    where: 'What-if（导入的名单）第 2 步：达到搜索上限、显示的是复核通过的简单贪心方案时的补充说明',
    sample: {},
  },
  'import.whatif.size_warning': {
    where: 'What-if（导入的名单）第 2 步：学生数 × 机会数超过测试过的规模时的提醒',
    sample: { pairs: 42000, tested: 40000 },
  },
  'import.whatif.mode_line': { where: 'What-if（导入的名单）第 2 步：当前模式（mode 是 lib 的模式名）', sample: { mode: 'Protected mode' } },
  'import.whatif.g': { where: 'What-if（导入的名单）第 2 步：大数字「新增可达 G」；第 3 步基线表的列名', sample: {} },
  'import.whatif.g_hint': { where: 'What-if（导入的名单）第 2 步：大数字 G 下的说明', sample: {} },
  'import.whatif.l': { where: 'What-if（导入的名单）第 2 步：大数字「失去 L」与失去小节的标题；第 3 步基线表的列名', sample: {} },
  'import.whatif.l_hint': { where: 'What-if（导入的名单）第 2 步：大数字 L 下的说明', sample: {} },
  'import.whatif.n': { where: 'What-if（导入的名单）第 2 步：大数字「净变化 N」；第 3 步基线表的列名', sample: {} },
  'import.whatif.n_hint': { where: 'What-if（导入的名单）第 2 步：大格子「净变化」下的说明（只比较 G 与 L 的档位，没有确切数）', sample: {} },
  'import.whatif.net.no_change': { where: 'What-if（导入的名单）：净变化——新增与失去都是 0', sample: {} },
  'import.whatif.net.gain_exceeds_loss': { where: 'What-if（导入的名单）：净变化——新增的档位高于失去的档位', sample: {} },
  'import.whatif.net.loss_exceeds_gain': { where: 'What-if（导入的名单）：净变化——失去的档位高于新增的档位', sample: {} },
  'import.whatif.net.unclear': { where: 'What-if（导入的名单）：净变化——两个档位重叠，看不出哪个多', sample: {} },
  'import.whatif.r0': { where: 'What-if（导入的名单）第 2 步：方案前可达的对数', sample: {} },
  'import.whatif.r1': { where: 'What-if（导入的名单）第 2 步：方案后可达的对数', sample: {} },
  'import.whatif.total_cost': { where: 'What-if（导入的名单）第 2 步：总成本', sample: {} },
  'import.whatif.cost_value': {
    where: 'What-if（导入的名单）第 2 步：总成本的值（金额已带 $）',
    sample: { total: '$120', fixed: '$100', per_student: '$20' },
  },
  'import.whatif.not_evaluated': { where: 'What-if（导入的名单）第 2 步：没有评估时的总成本', sample: {} },
  'import.whatif.budget': { where: 'What-if（导入的名单）第 2 步：预算', sample: {} },
  'import.whatif.budget_value': { where: 'What-if（导入的名单）第 2 步：预算与余额（金额已带 $）', sample: { budget: '$1000', remaining: '$880' } },
  'import.whatif.selected_heading': { where: 'What-if（导入的名单）第 2 步：选中的措施与名额占用小标题', sample: {} },
  'import.whatif.selected_none': { where: 'What-if（导入的名单）第 2 步：方案没有启用任何措施时', sample: {} },
  'import.whatif.selected_item': {
    where: 'What-if（导入的名单）第 2 步：每项选中的措施（name 是主办方写的名称或措施的显示名）',
    sample: { name: 'Support measure 1: Device loan', students: '10–19', subtotal: '$300–$480', fixed: '$100', per_student: '$200–$380' },
  },
  'import.whatif.capacity_item': {
    where: 'What-if（导入的名单）第 2 步：每项措施的名额占用',
    sample: { name: 'Support measure 1: Device loan', used: '10–19', capacity: 20 },
  },
  'import.whatif.capacity_unlimited': {
    where: 'What-if（导入的名单）第 2 步：名额不限的措施',
    sample: { name: 'Support measure 2: Alternative way to take part' },
  },
  'import.whatif.verification_passed': { where: 'What-if（导入的名单）第 2 步：独立复核通过（小标题）', sample: {} },
  'import.whatif.verification_failed': { where: 'What-if（导入的名单）第 2 步：独立复核没通过（小标题）', sample: {} },
  'import.whatif.verification_intro': { where: 'What-if（导入的名单）第 2 步：独立复核的说明', sample: {} },
  'import.whatif.checks_summary': { where: 'What-if（导入的名单）第 2 步：展开逐项复核的开关', sample: { count: 16 } },
  'import.whatif.check_passed': { where: '逐项复核：通过的一项（label 是 lib 的检查名）', sample: { label: 'Within budget' } },
  'import.whatif.check_failed': { where: '逐项复核：没通过的一项（label 是 lib 的检查名）', sample: { label: 'Within budget' } },
  'import.whatif.withheld': {
    where: 'What-if（导入的名单）第 2 步：因含确切计数而不显示的说明的条数',
    sample: { count: 2 },
  },
  'import.whatif.uncovered_heading': { where: 'What-if（导入的名单）第 2 步：「仍未覆盖」小标题', sample: {} },
  'import.whatif.uncovered_pairs_label': { where: '「仍未覆盖」：方案后仍不可达的对数（整份名单的总数）的标签', sample: {} },
  'import.whatif.uncovered_none_label': {
    where: '「仍未覆盖」：方案后没有任何可达机会的学生数的标签（值可能是「Too few to show」）',
    sample: {},
  },
  'import.whatif.uncovered_caption': { where: '「仍未覆盖」：按原因分的表的表题', sample: {} },
  'import.whatif.uncovered_col.reason': { where: '「仍未覆盖」表的表头「原因」', sample: {} },
  'import.whatif.uncovered_kind.revoked': { where: '「仍未覆盖」的原因：已有支持被收回', sample: {} },
  'import.whatif.uncovered_kind.eligibility': { where: '「仍未覆盖」的原因：不符合资格', sample: {} },
  'import.whatif.uncovered_kind.device': { where: '「仍未覆盖」的原因：仍缺设备', sample: {} },
  'import.whatif.uncovered_kind.transport': { where: '「仍未覆盖」的原因：仍缺交通', sample: {} },
  'import.whatif.uncovered_kind.cost': { where: '「仍未覆盖」的原因：仍缺费用', sample: {} },
  'import.whatif.uncovered_kind.time': { where: '「仍未覆盖」的原因：仍缺时间', sample: {} },
  'import.whatif.uncovered_kind.unknown': { where: '「仍未覆盖」的原因：信息不足、无法判断', sample: {} },
  'import.whatif.uncovered_cause': {
    where: '「仍未覆盖」表下方：每种原因的可能原因（cause 是 lib 的固定英文）',
    sample: { reason: 'Still missing a device', cause: 'capacity is full' },
  },
  'import.whatif.uncovered_note': { where: '「仍未覆盖」表下方的计数口径说明', sample: {} },

  'import.whatif.reference_heading': { where: 'What-if（导入的名单）第 3 步：对比与假设的小标题', sample: {} },
  'import.whatif.baselines_heading': { where: 'What-if（导入的名单）第 3 步：基线对比小标题', sample: {} },
  'import.whatif.baselines_intro': {
    where: 'What-if（导入的名单）第 3 步：基线对比的说明（只显示复核后重算的数；各做法自己声称的数不显示，因为可能露出小群体）',
    sample: {},
  },
  'import.whatif.baselines_none': { where: 'What-if（导入的名单）第 3 步：没有跑基线对比时', sample: {} },
  'import.whatif.baselines_withheld': {
    where: 'What-if（导入的名单）第 3 步：基线对比下方，因含各做法自己的计数而不显示的说明条数',
    sample: { count: 3 },
  },
  'import.whatif.baselines_too_large': {
    where: 'What-if（导入的名单）第 3 步：名单太大、不做基线对比时的说明（上限与这份名单的对数）',
    sample: { limit: 3000, pairs: 4000 },
  },
  'import.whatif.baselines_region': { where: '读屏标签：基线对比表外层的横向滚动区域', sample: {} },
  'import.whatif.baselines_caption': { where: 'What-if（导入的名单）第 3 步：基线对比表的表题', sample: {} },
  'import.whatif.baseline_col.approach': { where: '基线对比表的表头「做法」', sample: {} },
  'import.whatif.baseline_col.executable': { where: '基线对比表的表头「可执行检查」', sample: {} },
  'import.whatif.baseline_col.verified': { where: '基线对比表的表头「复核后可达」', sample: {} },
  'import.whatif.baseline_col.g': { where: '基线对比表的表头「新增 G」', sample: {} },
  'import.whatif.baseline_col.cost': { where: '基线对比表的表头「成本」', sample: {} },
  'import.whatif.baseline_col.repaired': { where: '基线对比表的表头「先到先得截断后」', sample: {} },
  'import.whatif.baseline_col.requirements': { where: '基线对比表的表头「是否满足主办方要求」', sample: {} },
  'import.whatif.passed': { where: '基线对比表：可执行检查通过', sample: {} },
  'import.whatif.failed': { where: '基线对比表：可执行检查没通过', sample: {} },
  'import.whatif.not_executable': { where: '基线对比表：方案不可执行（代替数字）', sample: {} },
  'import.whatif.baseline_why_title': {
    where: '基线对比表：「为什么不可执行」弹窗的标题（approach 是 lib 的做法名）',
    sample: { approach: 'B: student-side planner' },
  },
  'import.whatif.baseline_why': {
    where: '基线对比表：「为什么不可执行」弹窗的正文（checks 是 lib 的检查名，用逗号连起来）',
    sample: { checks: 'Within capacity, Within budget' },
  },
  'import.whatif.baseline_why_hidden': { where: '基线对比表：「为什么不可执行」弹窗的第二句', sample: {} },
  'import.whatif.coordination': { where: '基线对比表：D 行的协调轮数（text 是 lib 的说明）', sample: { text: '2 rounds, converged' } },
  'import.whatif.repaired_net': { where: '基线对比表：先到先得截断后的净变化（已带正负号）', sample: { n: 'More gained than lost' } },
  'import.whatif.details': { where: '基线对比表：打开截断明细弹窗的按钮', sample: {} },
  'import.whatif.repaired_title': {
    where: '基线对比表：截断明细弹窗的标题（approach 是 lib 的做法名）',
    sample: { approach: 'C: organizer-side planner' },
  },
  'import.whatif.repaired_intro': { where: '基线对比表：截断明细弹窗的第一句', sample: {} },
  'import.whatif.repaired_values': {
    where: '基线对比表：截断明细弹窗里的数字（n 已带正负号，cost 已带 $）',
    sample: { r1: '20–29', g: 'fewer than 10', l: '0', n: 'More gained than lost', cost: '$20–$180' },
  },
  'import.whatif.assumptions_heading': { where: 'What-if（导入的名单）第 3 步：假设与不确定性小标题', sample: {} },
  'import.whatif.solver_notes': { where: 'What-if（导入的名单）第 3 步：展开求解器说明的开关', sample: {} },

  'import.report.pairs': { where: '两份报告（导入的名单）：表头「对数」', sample: {} },
  'import.report.read_why': { where: '两份报告（导入的名单）：打开原因弹窗的按钮', sample: {} },

  'import.barriers.heading': { where: '演示模式的障碍汇总（导入的名单）：页面大标题', sample: {} },
  'import.barriers.back_link': { where: '演示模式的障碍汇总（导入的名单）：回到导入名单上的 What-if 的链接', sample: {} },
  'import.barriers.aggregate': {
    where: '障碍汇总（导入的名单）：说明框，只显示计数、不显示名单里的任何一行，设置来自 What-if 第 1 步',
    sample: {},
  },
  'import.barriers.no_settings': { where: '障碍汇总（导入的名单）：还没有第 1 步的设置时（如刷新之后）', sample: {} },
  'import.barriers.invalid_settings': { where: '障碍汇总（导入的名单）：第 1 步的设置没填完时', sample: {} },
  'import.barriers.step1_link': { where: '障碍汇总（导入的名单）：去 What-if 第 1 步的链接', sample: {} },
  'import.barriers.section_heading': { where: '障碍汇总（导入的名单）：计数小节的标题', sample: {} },
  'import.barriers.totals': {
    where: '障碍汇总（导入的名单）：整份名单的总数（学生、项目与机会、对数）与评估日期',
    sample: { students: 50, opportunities: 2, pairs: 100, date: '2026-12-01' },
  },
  'import.barriers.reachable_now_total': {
    where: '障碍汇总（导入的名单）：总数行里现在可达的对数（与 What-if 的「Reachable before」是同一格；count 是数字或「Too few to show」）',
    sample: { count: '10–19' },
  },
  'import.barriers.eligibility.region': { where: '读屏标签：资格表外层的横向滚动区域', sample: {} },
  'import.barriers.eligibility.caption': { where: '障碍汇总（导入的名单）：资格表的表题', sample: {} },
  'import.barriers.eligibility.col_status': { where: '资格表的表头「资格」', sample: {} },
  'import.barriers.eligibility.col_unresolved': { where: '资格表的表头「有未化解的障碍」', sample: {} },
  'import.barriers.eligibility.col_could': { where: '资格表的表头「措施可能使其可达（上界）」', sample: {} },
  'import.barriers.eligibility.col_cannot': { where: '资格表的表头「措施不能使其可达」', sample: {} },
  'import.barriers.eligibility.col_why': { where: '资格表的表头「为什么」', sample: {} },
  'import.barriers.eligibility.why_title': {
    where: '资格表：原因弹窗的标题（status 是 lib 的资格状态名）',
    sample: { status: 'Not eligible' },
  },
  'import.barriers.detail.caption': { where: '障碍汇总（导入的名单）：资格明细表的表题', sample: {} },
  'import.barriers.detail.col_type': { where: '资格明细表的表头「要求类型」', sample: {} },
  'import.barriers.detail.col_not_eligible': { where: '资格明细表的表头「不符合的对」', sample: {} },
  'import.barriers.detail.col_unknown': { where: '资格明细表的表头「无法确认的对」', sample: {} },
  'import.barriers.barrier.region': { where: '读屏标签：障碍表外层的横向滚动区域', sample: {} },
  'import.barriers.barrier.caption': { where: '障碍汇总（导入的名单）：障碍表的表题', sample: {} },
  'import.barriers.barrier.col_barrier': { where: '障碍表的表头「障碍」', sample: {} },
  'import.barriers.barrier.col_affected': { where: '障碍表的表头「受影响的对」', sample: {} },
  'import.barriers.barrier.col_removable': { where: '障碍表的表头「措施可以去掉（上界）」', sample: {} },
  'import.barriers.barrier.col_not_removable': { where: '障碍表的表头「措施去不掉」', sample: {} },
  'import.barriers.reason.region': { where: '读屏标签：不可去掉原因表外层的横向滚动区域', sample: {} },
  'import.barriers.reason.caption': { where: '障碍汇总（导入的名单）：不可去掉原因表的表题', sample: {} },
  'import.barriers.reason.col_reason': { where: '不可去掉原因表的表头「原因」', sample: {} },
  'import.barriers.participation.region': { where: '读屏标签：参与形式表外层的横向滚动区域', sample: {} },
  'import.barriers.participation.caption': { where: '障碍汇总（导入的名单）：参与形式表的表题', sample: {} },
  'import.barriers.participation.col_format': { where: '参与形式表的表头「形式」', sample: {} },
  'import.barriers.participation.col_transport_limited': { where: '参与形式表的表头「交通受限或没有」', sample: {} },
  'import.barriers.participation.col_transport_missing': { where: '参与形式表的表头「交通没填」', sample: {} },
  'import.barriers.participation.col_internet': { where: '参与形式表的表头「没列家庭网络」', sample: {} },
  'import.barriers.participation.col_devices': { where: '参与形式表的表头「设备没填」', sample: {} },
  'import.barriers.participation.dash': { where: '参与形式表下方：横线表示不适用', sample: {} },
  'import.barriers.not_applicable': { where: '读屏文字：参与形式表里不适用的格子（屏幕上显示横线）', sample: {} },
  'import.barriers.other.heading': { where: '障碍汇总（导入的名单）：「对学生的其他要求」小标题', sample: {} },
  'import.barriers.team.caption': { where: '障碍汇总（导入的名单）：组队要求表的表题', sample: {} },
  'import.barriers.team.col': { where: '组队要求表的表头「组队要求」', sample: {} },
  'import.barriers.materials.caption': { where: '障碍汇总（导入的名单）：材料负担表的表题', sample: {} },
  'import.barriers.materials.col': { where: '材料负担表的表头「要准备的材料」', sample: {} },
  'import.barriers.col_of_which_eligible': { where: '组队要求表与材料负担表的表头「其中符合资格」', sample: {} },
  'import.barriers.summary.caption': { where: '障碍汇总（导入的名单）：汇总表的表题', sample: {} },
  'import.barriers.summary.col_count': { where: '汇总表的表头「计数」', sample: {} },
  'import.barriers.summary.reachable': { where: '汇总表的行：现在可达（整份名单的总数，照常显示）', sample: {} },
  'import.barriers.summary.not_eligible': { where: '汇总表的行：不符合资格', sample: {} },
  'import.barriers.summary.unknown': { where: '汇总表的行：可达性未知', sample: {} },
  'import.barriers.summary.unresolved': { where: '汇总表的行：至少有一个未化解的障碍', sample: {} },
  'import.barriers.summary.resolved': { where: '汇总表的行：至少有一个障碍已由已有支持化解', sample: {} },
  'import.barriers.summary.could': { where: '汇总表的行：措施可能使其可达（上界）', sample: {} },
  'import.barriers.missing.caption': { where: '障碍汇总（导入的名单）：缺失信息表的表题', sample: {} },
  'import.barriers.missing.col': { where: '缺失信息表的表头「信息种类」', sample: {} },
  'import.barriers.caveats': { where: '障碍汇总（导入的名单）：注意事项小标题', sample: {} },

  'import.problem.program.title_missing': { where: `${PROGRAM_PROBLEM}：没填名称`, sample: {} },
  'import.problem.program.title_too_long': { where: `${PROGRAM_PROBLEM}：名称太长`, sample: { max_chars: 120 } },
  'import.problem.program.format_missing': { where: `${PROGRAM_PROBLEM}：没选参与方式`, sample: {} },
  'import.problem.program.format_invalid': { where: `${PROGRAM_PROBLEM}：参与方式不合格`, sample: {} },
  'import.problem.program.fee_missing': { where: `${PROGRAM_PROBLEM}：没填费用`, sample: {} },
  'import.problem.program.fee_invalid': { where: `${PROGRAM_PROBLEM}：费用不合格`, sample: { max: 100000 } },
  'import.problem.program.hours_missing': { where: `${PROGRAM_PROBLEM}：没填每周小时`, sample: {} },
  'import.problem.program.hours_invalid': { where: `${PROGRAM_PROBLEM}：每周小时不合格`, sample: { max: 168 } },
  'import.problem.program.travel_missing': { where: `${PROGRAM_PROBLEM}：线下 / 混合没说是否自费差旅`, sample: {} },
  'import.problem.program.travel_with_online': { where: `${PROGRAM_PROBLEM}：线上项目却说要自费差旅`, sample: {} },
  'import.problem.program.place_missing': { where: `${PROGRAM_PROBLEM}：线下 / 混合的城市和州都没填`, sample: {} },
  'import.problem.program.place_too_long': { where: `${PROGRAM_PROBLEM}：城市或州太长`, sample: { max_chars: 60 } },
  'import.problem.program.devices_missing': { where: `${PROGRAM_PROBLEM}：没回答需要什么设备`, sample: {} },
  'import.problem.program.device_invalid': { where: `${PROGRAM_PROBLEM}：不认识的设备（value 原样）`, sample: { value: 'phone' } },
  'import.problem.program.grade_invalid': { where: `${PROGRAM_PROBLEM}：年级不合格`, sample: { min: 1, max: 17 } },
  'import.problem.program.grade_range_reversed': { where: `${PROGRAM_PROBLEM}：最低年级高于最高年级`, sample: {} },
  'import.problem.program.too_few_in_scope': {
    where: `${PROGRAM_PROBLEM}：年级范围只留下不到 10 名学生，这次不显示任何结果（年级范围控件旁边）`,
    sample: { min: 10 },
  },

  'import.problem.measure.type_missing': { where: `${MEASURE_PROBLEM}：没选类型`, sample: {} },
  'import.problem.measure.type_invalid': { where: `${MEASURE_PROBLEM}：类型不合格`, sample: {} },
  'import.problem.measure.quantity_missing': { where: `${MEASURE_PROBLEM}：没填名额`, sample: {} },
  'import.problem.measure.quantity_invalid': { where: `${MEASURE_PROBLEM}：名额不合格`, sample: { max: 100000 } },
  'import.problem.measure.unit_cost_missing': { where: `${MEASURE_PROBLEM}：没填每人成本`, sample: {} },
  'import.problem.measure.unit_cost_invalid': { where: `${MEASURE_PROBLEM}：每人成本不合格`, sample: { max: 10000000 } },
  'import.problem.measure.fixed_cost_invalid': { where: `${MEASURE_PROBLEM}：固定成本不合格`, sample: { max: 10000000 } },
  'import.problem.measure.amount_missing': { where: `${MEASURE_PROBLEM}：费用减免没说覆盖什么`, sample: {} },
  'import.problem.measure.amount_invalid': { where: `${MEASURE_PROBLEM}：金额不合格`, sample: { max: 10000000 } },
  'import.problem.measure.hours_missing': { where: `${MEASURE_PROBLEM}：时间支持没填小时`, sample: {} },
  'import.problem.measure.hours_invalid': { where: `${MEASURE_PROBLEM}：时间支持的小时不合格`, sample: { max: 168 } },
  'import.problem.measure.device_missing': { where: `${MEASURE_PROBLEM}：借设备没选设备`, sample: {} },
  'import.problem.measure.device_invalid': { where: `${MEASURE_PROBLEM}：设备不合格`, sample: {} },
  'import.problem.measure.field_not_applicable': {
    where: `${MEASURE_PROBLEM}：这个类型不用的字段填了值（field 是字段的机器名）`,
    sample: { field: 'amount_usd' },
  },
  'import.problem.measure.opportunity_ids_empty': { where: `${MEASURE_PROBLEM}：「只对这些有效」一个都没勾`, sample: {} },
  'import.problem.measure.opportunity_unknown': {
    where: `${MEASURE_PROBLEM}：适用的机会不在场景里（opportunity_id 是机器值）`,
    sample: { opportunity_id: 'galaxy-zoo' },
  },
  'import.problem.measure.opportunity_duplicate': {
    where: `${MEASURE_PROBLEM}：适用的机会重复（opportunity_id 是机器值）`,
    sample: { opportunity_id: 'galaxy-zoo' },
  },
  'import.problem.measure.label_too_long': { where: `${MEASURE_PROBLEM}：名称太长`, sample: { max_chars: 60 } },

  'import.problem.scenario.no_students': { where: `${SCENARIO_PROBLEM}：名单里没有学生`, sample: {} },
  'import.problem.scenario.too_many_students': { where: `${SCENARIO_PROBLEM}：名单太大`, sample: { count: 2001, max: 2000 } },
  'import.problem.scenario.saved_list_invalid': {
    where: `${SCENARIO_PROBLEM}：保存的名单里有不再符合导入规则的行（只给行数，不显示行内容）`,
    sample: { rows: 3 },
  },
  'import.problem.scenario.evaluation_date_invalid': { where: `${SCENARIO_PROBLEM}：读不到今天的日期`, sample: {} },
  'import.problem.scenario.no_opportunities': { where: `${SCENARIO_PROBLEM}：没有任何项目或机会`, sample: {} },
  'import.problem.scenario.opportunity_invalid': {
    where: `${SCENARIO_PROBLEM}：第几个项目或机会读不出来（index 从 1 起）`,
    sample: { index: 2 },
  },
  'import.problem.scenario.opportunity_duplicate': {
    where: `${SCENARIO_PROBLEM}：同一个机会选了两次（opportunity_id 是机器值）`,
    sample: { opportunity_id: 'galaxy-zoo' },
  },
  'import.problem.scenario.budget_missing': { where: `${SCENARIO_PROBLEM}：没填预算`, sample: {} },
  'import.problem.scenario.budget_invalid': { where: `${SCENARIO_PROBLEM}：预算不合格`, sample: { max: 10000000 } },
  'import.problem.scenario.too_many_measures': { where: `${SCENARIO_PROBLEM}：措施太多`, sample: { count: 31, max: 30 } },
  'import.saved.reimport_link': { where: '两份报告（导入的名单）：保存的名单不能用时，去导入页重新导入的链接', sample: {} },

  'import.note.data_imported_list': { where: `${NOTE}：数据来源（学生来自导入的名单，措施与预算是主办方填的）`, sample: {} },
  'import.note.opportunities_catalog': { where: `${NOTE}：用了几个目录里的真实机会`, sample: { count: 2 } },
  'import.note.opportunities_organizer_program': { where: `${NOTE}：主办方自己描述的项目有几个（未核实）`, sample: { count: 1 } },
  'import.note.opportunities_placeholder': { where: `${NOTE}：占位机会有几个`, sample: { count: 1 } },
  'import.note.program_no_other_eligibility_limits': {
    where: `${NOTE}：自己的项目里，表单没问到的资格条件都按「没有」算`,
    sample: {},
  },
  'import.note.program_no_deadline': { where: `${NOTE}：自己的项目按没有截止日期算`, sample: {} },
  'import.note.program_no_prep': { where: `${NOTE}：自己的项目按除费用外没有准备时间或花费算`, sample: {} },
  'import.note.solver_simulated_imported_list': { where: 'What-if（导入的名单）第 3 步：求解器说明里的模拟说明', sample: {} },
  'import.note.baselines_d_tie_this_list': { where: 'What-if（导入的名单）第 3 步：基线对比下方，基线 D 与联合求解打平的说明', sample: {} },
  'import.note.baselines_simulated_imported_list': { where: 'What-if（导入的名单）第 3 步：基线对比下方的模拟说明', sample: {} },

  'import.blindspots.entry.link': {
    where: '去盲区报告页的链接：/organizer（示例场景与导入的名单两种视图、正式模式）与导入名单上的障碍汇总，名单状态小节下面',
    sample: {},
  },
  'import.blindspots.entry.for_list': { where: `${PAGE}：导入成功后「Use this list」里去盲区报告页的链接`, sample: {} },
  'import.blindspots.meta_title': { where: `${BLIND}：浏览器标签页标题（元数据）`, sample: {} },
  'import.blindspots.meta_description': { where: `${BLIND}：页面描述（元数据）`, sample: {} },
  'import.blindspots.heading': { where: `${BLIND}：页面大标题`, sample: {} },
  'import.blindspots.intro.leads': { where: `${BLIND_INTRO}第一句（加粗）：只列值得进一步了解的地方，不是结论`, sample: {} },
  'import.blindspots.intro.catalog_only': { where: `${BLIND_INTRO}：计数只含本站核实收录的机会，没收录不等于没有`, sample: {} },
  'import.blindspots.intro.not_demand': { where: `${BLIND_INTRO}：名单是自己的学生，不代表当地需求；本站注册人数也不当需求`, sample: {} },
  'import.blindspots.intro.deadline': { where: `${BLIND_INTRO}：过了截止日期的不算（还没读到今天的日期时）`, sample: {} },
  'import.blindspots.intro.deadline_date': {
    where: `${BLIND_INTRO}：评估日与「截止日期早于这一天的不算」（读到今天的日期后）`,
    sample: { date: '2026-12-01' },
  },
  'import.blindspots.list.none_hint': { where: `${BLIND}：没有保存的名单时，名单状态小节下面的一句说明`, sample: {} },
  'import.blindspots.based_on': { where: `${BLIND}：每条发现与「数据不足」框里，依据列表前的标签`, sample: {} },
  'import.blindspots.insufficient.heading': { where: `${BLIND}：目录数据不足时醒目框的标题（不下结论）`, sample: {} },
  'import.blindspots.insufficient.body': {
    where: `${BLIND}：目录数据不足时醒目框的说明（计入的机会不到 min_total 条之前不指出任何可能的空白）`,
    sample: { min_total: 40 },
  },
  'import.blindspots.insufficient.tables': { where: `${BLIND}：目录数据不足时醒目框最后一句（下面的表照常给出计数）`, sample: {} },
  'import.blindspots.findings.heading': { where: `${BLIND}：发现小节的标题（数据够时）`, sample: {} },
  'import.blindspots.findings.intro': { where: `${BLIND}：发现小节的说明（每条是线索，不是结论）`, sample: {} },
  'import.blindspots.findings.none': { where: `${BLIND}：数据够、但没有任何发现时的一句（下面照样附目录的依据）`, sample: {} },

  'import.blindspots.finding.category_without_online.title': {
    where: `${FINDING}「某类别没有线上机会」的标题（category 是类别的英文名）`,
    sample: { category: 'Internship' },
  },
  'import.blindspots.finding.category_without_online.counts': {
    where: `${FINDING}「某类别没有线上机会」：该类别按形式的条数（含形式未知的条数）`,
    sample: { total: 7, in_person: 5, hybrid: 1, unknown: 1 },
  },
  'import.blindspots.finding.category_without_online.unknown': {
    where: `${FINDING}「某类别没有线上机会」：形式未知的可能是线上（有形式未知的条数时）`,
    sample: {},
  },
  'import.blindspots.finding.category_without_online.hybrid': {
    where: `${FINDING}「某类别没有线上机会」：混合形式不算线上（有混合的条数时）`,
    sample: {},
  },
  'import.blindspots.finding.category_without_online.check': { where: `${FINDING}「某类别没有线上机会」：值得了解什么`, sample: {} },
  'import.blindspots.finding.us_states_few_local.title': { where: `${FINDING}「美国几乎没有线下机会的州」的标题`, sample: {} },
  'import.blindspots.finding.us_states_few_local.intro': {
    where: `${FINDING}「美国几乎没有线下机会的州」：看了多少个州、特区和属地（56 个）`,
    sample: { considered: 56 },
  },
  'import.blindspots.finding.us_states_few_local.small_catalog': {
    where: `${FINDING}「美国几乎没有线下机会的州」：目录里带州代码的线下 / 混合机会一共几条（大多数地方为 0 可能只是因为目录小）`,
    sample: { counted_local: 60, considered: 56 },
  },
  'import.blindspots.finding.us_states_few_local.none': {
    where: `${FINDING}「美国几乎没有线下机会的州」：0 条的有几个，州代码（逗号分隔，不翻译）`,
    sample: { count: 52, codes: 'AL, AK, AZ' },
  },
  'import.blindspots.finding.us_states_few_local.few': {
    where: `${FINDING}「美国几乎没有线下机会的州」：有 1 到 few_max 条的有几个，州代码（逗号分隔，不翻译；句子不能依赖 few_max 的值）`,
    sample: { few_max: 1, count: 1, codes: 'MA' },
  },
  'import.blindspots.finding.us_states_few_local.format_unknown': {
    where: `${FINDING}「美国几乎没有线下机会的州」：线下 + 混合不超过 few_max、但有形式未知机会（可能是线下的）的地方，州代码（逗号分隔，不翻译；没有时不显示）`,
    sample: { few_max: 1, count: 2, codes: 'NM, WY' },
  },
  'import.blindspots.finding.us_states_few_local.check': { where: `${FINDING}「美国几乎没有线下机会的州」：值得了解什么`, sample: {} },
  'import.blindspots.finding.roster_region_few_local.title': {
    where: `${FINDING}「名单里的地区几乎没有线下机会」的标题（place 是地区的写法，如 TX (US)）`,
    sample: { place: 'TX (US)' },
  },
  'import.blindspots.finding.roster_region_few_local.counts': {
    where: `${FINDING}「名单里的地区几乎没有线下机会」：名单里这里至少有 min_group_size 名学生（不出确切人数），并列目录里的线下 / 混合条数`,
    sample: { min_group_size: 10, in_person: 0, hybrid: 1 },
  },
  'import.blindspots.finding.roster_region_few_local.side_by_side': {
    where: `${FINDING}「名单里的地区几乎没有线下机会」：只是把名单和目录并列，名单不是当地需求`,
    sample: {},
  },

  'import.blindspots.basis.catalog_counted': {
    where: `${BASIS}：计入了多少条（都在官方网站上核对过）、至少需要多少条（数据不足的框里也有）`,
    sample: { counted: 27, min_total: 40 },
  },
  'import.blindspots.basis.evaluation_date': { where: `${BASIS}：评估日`, sample: { date: '2026-12-01' } },
  'import.blindspots.basis.catalog_excluded': {
    where: `${BASIS}：目录共几条，没计入的（过期、示例、没在官方网站上核对过）各几条`,
    sample: { input_total: 20, expired: 1, made_up: 0, unverified_source: 0 },
  },
  'import.blindspots.basis.category_formats': {
    where: `${BASIS}：某类别按形式的条数（category 是类别的英文名）`,
    sample: { category: 'Internship', total: 7, online: 0, in_person: 5, hybrid: 1, unknown: 1 },
  },
  'import.blindspots.basis.category_min_known_format': { where: `${BASIS}：判断类别有没有线上机会的门槛`, sample: { min: 5 } },
  'import.blindspots.basis.us_state_local_summary': {
    where: `${BASIS}：美国各州、特区和属地里，线下 + 混合为 0 / 1 到 few_max / 不超过 few_max 但有形式未知机会 / 更多的各有几个（四项合计 = considered）`,
    sample: { considered: 56, with_none: 52, few_max: 1, with_few: 1, with_more: 3, with_format_unknown: 2 },
  },
  'import.blindspots.basis.region_local': {
    where: `${BASIS}：某个地区的线下 / 混合 / 形式未知条数（place 是地区的写法）`,
    sample: { place: 'TX (US)', in_person: 1, hybrid: 0, format_unknown: 0 },
  },
  'import.blindspots.basis.us_state_unknown_local': {
    where: `${BASIS}：在美国但没写州的线下 / 混合 / 形式未知条数`,
    sample: { in_person: 1, hybrid: 0, format_unknown: 0 },
  },
  'import.blindspots.basis.location_unknown_local': {
    where: `${BASIS}：没写国家的线下 / 混合 / 形式未知条数`,
    sample: { in_person: 0, hybrid: 0, format_unknown: 4 },
  },
  'import.blindspots.basis.online_region_requirements': {
    where: `${BASIS}：全目录的线上机会按地区要求分三栏`,
    sample: { no_region_requirement: 24, region_limited: 2, region_unclear: 0 },
  },
  'import.blindspots.basis.region_online': {
    where: `${BASIS}：线上机会对某个地区开不开放（四栏；place 是地区的写法）`,
    sample: { place: 'TX (US)', no_region_requirement: 24, includes_region: 2, excludes_region: 0, partial_or_unclear: 0 },
  },
  'import.blindspots.basis.few_local_max': { where: `${BASIS}：「线下机会很少」的门槛`, sample: { max: 1 } },
  'import.blindspots.basis.roster_region_students': {
    where: `${BASIS}：整份名单人数，这个地区至少有 min_group_size 名学生（不出确切人数；不是当地需求；place 是地区的写法）`,
    sample: { place: 'TX (US)', roster_total: 40, min_group_size: 10 },
  },

  'import.blindspots.not_concluded.heading': { where: `${BLIND}：「不下结论」小节的标题`, sample: {} },
  'import.blindspots.not_concluded.intro': { where: `${BLIND}：「不下结论」小节的说明`, sample: {} },
  'import.blindspots.not_concluded.catalog_too_small': {
    where: `${NOT_CONCLUDED}：整份目录计入的条数不够`,
    sample: { counted: 19, min_total: 40 },
  },
  'import.blindspots.not_concluded.category_too_small': {
    where: `${NOT_CONCLUDED}：某类别没有线上机会，但形式已知的条数不到门槛，所以不说它没有线上机会（category 是类别的英文名）`,
    sample: { category: 'Fellowship', known_format: 0, total: 3, min_known_format: 5 },
  },
  'import.blindspots.not_concluded.roster_too_small': {
    where: `${NOT_CONCLUDED}：名单不到 10 人，不做地区对照`,
    sample: { student_count: 8, min_group_size: 10 },
  },
  'import.blindspots.not_concluded.roster_other_places': {
    where: `${NOT_CONCLUDED}：学生少于 min_group_size 名的地方和地点不明的学生不逐个列出、不比较；列出会让人算出很小人数的地方也不列`,
    sample: { min_group_size: 10 },
  },
  'import.blindspots.not_concluded.us_local_too_few': {
    where: `${NOT_CONCLUDED}：目录里有美国州代码的线下 + 混合机会不够，不判断任何地方的线下机会多少`,
    sample: { counted_local: 14, min_local: 56 },
  },

  'import.blindspots.roster.heading': { where: `${ROSTER}的标题`, sample: {} },
  'import.blindspots.roster.intro': { where: `${ROSTER}的说明（只是帮你决定看哪里，名单不是当地需求）`, sample: {} },
  'import.blindspots.roster.too_small': {
    where: `${ROSTER}：名单不到 10 人时代替表格的一句`,
    sample: { count: 8, min: 10 },
  },
  'import.blindspots.roster.listed_only': {
    where: `${ROSTER}：表上方，只列学生不少于 min 名的地方，不显示每个地方的人数`,
    sample: { min: 10 },
  },
  'import.blindspots.roster.none_listed': {
    where: `${ROSTER}：一个地方都没有列出时代替表格的一句（不断言是因为人数不够：有的地方为保护小组人数也不列）`,
    sample: {},
  },
  'import.blindspots.roster.others_note': {
    where: `${ROSTER}：表下固定的一句（学生少于 min 名的地方和地点不明的学生不列出、不比较；列出会让人算出很小人数的地方也不列）`,
    sample: { min: 10 },
  },
  'import.blindspots.roster.caption': { where: `${ROSTER}：表题`, sample: {} },
  'import.blindspots.roster.region': { where: `读屏标签：${ROSTER}表外层的横向滚动区域`, sample: {} },
  'import.blindspots.roster.col_place': { where: `${BLIND}：地区对照表与地区分布表的第一列表头`, sample: {} },
  'import.blindspots.roster.col_in_person': { where: `${ROSTER}表：目录里线下条数一列的表头`, sample: {} },
  'import.blindspots.roster.col_hybrid': { where: `${ROSTER}表：目录里混合条数一列的表头`, sample: {} },
  'import.blindspots.roster.col_unknown': { where: `${ROSTER}表：目录里形式未知条数一列的表头`, sample: {} },
  'import.blindspots.roster.col_status': { where: `${ROSTER}表：状态一列的表头`, sample: {} },
  'import.blindspots.roster.status.flagged': { where: `${ROSTER_STATUS}：线下 / 混合很少，列在发现里`, sample: {} },
  'import.blindspots.roster.status.not_flagged': {
    where: `${ROSTER_STATUS}：线下 / 混合多于 max 条，或这里有形式未知的机会，不列`,
    sample: { max: 1 },
  },
  'import.blindspots.roster.status.catalog_insufficient': { where: `${ROSTER_STATUS}：目录数据不足，不判断`, sample: {} },
  'import.blindspots.roster.status.local_insufficient': {
    where: `${ROSTER_STATUS}：目录里带美国州代码的线下 + 混合机会不到 min 条，不判断任何地方（含美国以外的国家）的线下机会多少`,
    sample: { min: 56 },
  },

  'import.blindspots.place.us_state': {
    where: `${BLIND}：美国某个州 / 特区 / 属地的写法（state 是州代码，不翻译；填进别的句子的 {place}，也是表格的行头）`,
    sample: { state: 'TX' },
  },
  'import.blindspots.place.country': {
    where: `${BLIND}：美国以外某个国家的写法（country 是国家代码，不翻译；填进别的句子的 {place}，也是表格的行头）`,
    sample: { country: 'CA' },
  },

  'import.blindspots.catalog.heading': { where: `${CATALOG}的标题`, sample: {} },
  'import.blindspots.catalog.as_listed': { where: `${CATALOG}的说明（这些表只是现有收录情况）`, sample: {} },
  'import.blindspots.catalog.totals': { where: `${CATALOG}：目录共几条、计入几条`, sample: { input_total: 20, counted: 19 } },
  'import.blindspots.catalog.col_count': { where: `${CATALOG}：各表计数一列的表头`, sample: {} },
  'import.blindspots.format.caption': { where: `${CATALOG}：按形式的表题`, sample: {} },
  'import.blindspots.format.col': { where: `${CATALOG}：按形式表的第一列表头`, sample: {} },
  'import.blindspots.format.online': { where: `${CATALOG}：参与形式「线上」（行头与列头）`, sample: {} },
  'import.blindspots.format.in_person': { where: `${CATALOG}：参与形式「线下」（行头与列头）`, sample: {} },
  'import.blindspots.format.hybrid': { where: `${CATALOG}：参与形式「混合」（行头与列头）`, sample: {} },
  'import.blindspots.format.unknown': { where: `${CATALOG}：参与形式「未知」（行头与列头）`, sample: {} },
  'import.blindspots.format.total': { where: `${CATALOG}：按形式表的合计行`, sample: {} },
  'import.blindspots.category.caption': { where: `${CATALOG}：类别 × 形式的表题`, sample: {} },
  'import.blindspots.category.region': { where: `读屏标签：${CATALOG}里类别 × 形式表外层的横向滚动区域`, sample: {} },
  'import.blindspots.category.col': { where: `${CATALOG}：类别 × 形式表的第一列表头`, sample: {} },
  'import.blindspots.category.col_all': { where: `${CATALOG}：类别 × 形式表的「全部形式」一列表头`, sample: {} },
  'import.blindspots.places.caption': { where: `${CATALOG}：按地区的表题`, sample: {} },
  'import.blindspots.places.region': { where: `读屏标签：${CATALOG}里按地区表外层的横向滚动区域`, sample: {} },
  'import.blindspots.places.us_state_unknown': { where: `${CATALOG}：按地区表里「在美国但没写州」一行`, sample: {} },
  'import.blindspots.places.location_unknown': { where: `${CATALOG}：按地区表里「没写国家」一行`, sample: {} },
  'import.blindspots.places.others_zero': {
    where: `${CATALOG}：按地区表下面，没列出的州 / 特区 / 属地都是 0，以及没列出的个数（句子不依赖单复数）`,
    sample: { count: 52 },
  },
  'import.blindspots.places.all_zero': {
    where: `${CATALOG}：按地区表下面，一个州都没列出时（全部是 0），以及一共几个（句子不依赖单复数）`,
    sample: { count: 56 },
  },
  'import.blindspots.places.online_note': { where: `${CATALOG}：按地区表下面，线上机会不按地点数`, sample: {} },
  'import.blindspots.online.caption': { where: `${CATALOG}：线上机会按地区要求的表题`, sample: {} },
  'import.blindspots.online.col': { where: `${CATALOG}：线上机会表的第一列表头`, sample: {} },
  'import.blindspots.online.no_region_requirement': { where: `${CATALOG}：线上机会表「没有地区要求」一行`, sample: {} },
  'import.blindspots.online.region_limited': { where: `${CATALOG}：线上机会表「限某些地区」一行`, sample: {} },
  'import.blindspots.online.region_unclear': { where: `${CATALOG}：线上机会表「地区要求看不懂」一行`, sample: {} },
  'import.blindspots.excluded.caption': { where: `${CATALOG}：没计入的机会的表题`, sample: {} },
  'import.blindspots.excluded.col': { where: `${CATALOG}：没计入表的第一列表头`, sample: {} },
  'import.blindspots.excluded.expired': { where: `${CATALOG}：没计入表「截止日期早于评估日」一行`, sample: { date: '2026-12-01' } },
  'import.blindspots.excluded.sample': { where: `${CATALOG}：没计入表「示例机会」一行`, sample: {} },
  'import.blindspots.excluded.unverified_source': { where: `${CATALOG}：没计入表「来源未核实」一行`, sample: {} },
};

export interface TranslationEntry {
  code: ImportMessageKey;
  en: string;
  /** 「名字: 类型」清单，如 `row: number, column: string`；没有参数时为空字符串。 */
  params: string;
  where: string;
  sample: Record<string, string | number>;
}

/** 全部文字的清单，按目录顺序。 */
export function buildTranslationList(): TranslationEntry[] {
  return (Object.keys(IMPORT_MESSAGES) as ImportMessageKey[]).map((code) => {
    const { where, sample } = IMPORT_MESSAGE_META[code];
    return {
      code,
      en: IMPORT_MESSAGES[code],
      params: Object.entries(sample)
        .map(([name, value]) => `${name}: ${typeof value}`)
        .join(', '),
      where,
      sample: { ...sample },
    };
  });
}
