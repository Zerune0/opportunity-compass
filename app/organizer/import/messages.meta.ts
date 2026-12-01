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
  'import.entry.organizer.not_available': { where: '正式模式的 /organizer：报告还不可用的说明', sample: {} },
  'import.entry.barriers.meta_title': { where: '正式模式的 /organizer/barriers：浏览器标签页标题（元数据）', sample: {} },
  'import.entry.barriers.meta_description': { where: '正式模式的 /organizer/barriers：页面描述（元数据）', sample: {} },
  'import.entry.barriers.heading': { where: '正式模式的 /organizer/barriers：页面大标题', sample: {} },
  'import.entry.barriers.not_available': { where: '正式模式的 /organizer/barriers：还不可用的说明', sample: {} },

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
  'import.page.file.hint_again': { where: `${PAGE}：选文件控件下的说明（每次都会清空、可以再选同一个文件）`, sample: {} },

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
  'import.page.ok.memory': { where: `${PAGE}：导入成功后，名单只在页面内存里的说明`, sample: {} },
  'import.page.ok.remove': { where: `${PAGE}：导入成功后，清除名单的按钮`, sample: {} },
  'import.page.ok.blank_caption': { where: `${PAGE}：导入成功后，每列留空数表的表题`, sample: {} },
  'import.page.ok.blank_col_column': { where: `${PAGE}：每列留空数表的表头「Column」`, sample: {} },
  'import.page.ok.blank_col_count': { where: `${PAGE}：每列留空数表的表头（这一列留空的学生数）`, sample: {} },
  'import.page.ok.blank_not_in_file': { where: `${PAGE}：每列留空数表里，文件没有这一列时列名后的标注`, sample: {} },
  'import.page.ok.blank_suppressed': {
    where: `${PAGE}：每列留空数表里，为保护少于 10 名学生的小组（本组、其余的人，或两格相减得出的一组）不显示数字时`,
    sample: { min: 10 },
  },
  'import.page.ok.blank_hidden': { where: `${PAGE}：名单少于 10 名学生时，代替每列留空数表的一句话`, sample: { min: 10 } },
  'import.page.ok.no_breakdown': { where: `${PAGE}：每列留空数表下方，这一页不按取值分组、以后随报告提供`, sample: {} },
  'import.page.ok.not_available': { where: `${PAGE}：导入成功后，报告还不可用的说明`, sample: {} },
  'import.page.ok.small_list': { where: `${PAGE}：导入成功且少于 10 名学生时的说明`, sample: { min: 10 } },
  'import.page.ok.missing_heading': { where: `${PAGE}：导入成功后，「名单里没有什么」小标题`, sample: {} },
  'import.page.ok.missing.citizenship': { where: `${PAGE}：「名单里没有什么」列表：国籍 / 居留身份`, sample: {} },
  'import.page.ok.missing.age': { where: `${PAGE}：「名单里没有什么」列表：具体年龄`, sample: {} },
  'import.page.ok.missing.past_work': { where: `${PAGE}：「名单里没有什么」列表：过往作品与技能`, sample: {} },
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
