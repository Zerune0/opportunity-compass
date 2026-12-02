/**
 * lib/organizer-import — 主办方导入匿名学生名单（C1）。全部在浏览器里处理，不上传，不存储。
 * 规则见 C1 提案（第 1–3 节，Charles 已确认：有行内错误整份不导入、模板外的列整份拒绝、
 * under_13 的行照收、上限 2,000 行 / 1 MB）。
 *
 * 用法（页面）：
 * 1. checkRosterFile({ name, size })：读文件之前查扩展名和大小，不合格直接拒绝；
 * 2. importRoster(await file.text())：rejected（整份拒绝，不回显任何单元格内容）/ row_errors（逐行列出全部问题，
 *    整份不导入）/ ok（OrganizerImportRow[] + 每列留空数）；
 * 3. rosterToStudents / rosterToScenario：转成 StudentProfile[] / Scenario（origin: 'imported'、is_sample: false）。
 * 4.（C2）buildImportedScenario({ rows, evaluation_date, opportunities, measures, budget_usd })：名单 + 主办方第 1 步选的
 *    机会（目录里的，或 lib/joint/organizer-program 的 buildOrganizerProgram 描述的自己的项目）+ 主办方填的措施
 *    （OrganizerMeasureInput，validateOrganizerMeasures）+ 预算 → 场景或问题（代码 + 参数）。场景交给 lib/joint 的
 *    runImportedWhatIf（./whatif-imported）与 summarizeImportedBarriers（./barrier-report-imported），不要交给示例场景用的
 *    runWhatIf / summarizeBarriers（它们对导入的场景抛错）。
 * 模板下载：templateCsv()、exampleCsv()；页面上的列说明：COLUMNS（只有结构化的部分）。
 * 页面上显示计数一律经 protectCount：少于 MIN_GROUP_SIZE（10）名学生的组不显示数字（规则只有一份，在 lib/joint/small-cells；
 * C2 的两份报告用同一规则的整表版本 protectTable）。
 *
 * 结果里只有「代码 + 参数」（REJECTION_CODES / ROW_ERROR_CODES / NOTICE_CODES），不含英文句子：
 * 句子由界面层拼（app/organizer/import/ 的 messages.en.ts 与 present.ts），以后接翻译时只换那边。
 *
 * 纯函数、确定性：不读时钟、无随机、无 IO、不用浏览器 API。缺的值一律是 null（未知），不猜、不补默认值。
 * 本模块不 import lib/joint/scenarios（那是只在服务器端用的示例数据）。
 */
export {
  CA_PROVINCE_CODES,
  COLUMNS,
  COLUMN_NAMES,
  DEVICES_NONE,
  LIST_SEPARATOR,
  STATE_NAME_MAX_CHARS,
  US_NON_STATE_CODES,
  US_STATES,
  columnDef,
  isColumnName,
  type ColumnDef,
  type ColumnName,
  type ImportRowField,
  type NumberRange,
} from './columns';
export { detectDelimiter, parseCsv, stripBom, type CsvParseResult, type CsvRecord } from './csv';
export { ECHO_MAX_CHARS, columnLetter, isIdentifyingHeader, normalizeHeader, stripInvisible, trimCell } from './header';
export {
  NOTICE_CODES,
  REJECTION_CODES,
  ROW_ERROR_CODES,
  makeNotice,
  type HeaderRef,
  type ImportNotice,
  type ImportRejection,
  type NoticeCode,
  type NoticeParams,
  type RejectionCode,
  type RejectionParams,
  type RowError,
  type RowErrorCode,
  type RowErrorParams,
} from './messages';
export {
  MAX_FILE_BYTES,
  MAX_HEADER_CELLS,
  MAX_STUDENT_ROWS,
  ROW_ERRORS_SHOWN,
  checkRosterFile,
  importRoster,
  type ImportOk,
  type ImportResult,
  type ImportSummary,
  type RejectedResult,
  type RowErrorsResult,
} from './import';
export { IMPORTED_ID_PREFIX, rosterToScenario, rosterToStudents, type RosterScenarioOptions } from './convert';
export { MIN_GROUP_SIZE, protectCount, type ProtectedCount } from './protect';
export { csvLine, exampleCsv, templateCsv } from './template';
export {
  MAX_MEASURES,
  MEASURE_HOURS_MAX,
  MEASURE_ID_PREFIX,
  MEASURE_LABEL_MAX_CHARS,
  MEASURE_PROBLEM_CODES,
  MEASURE_QUANTITY_MAX,
  MONEY_MAX_USD,
  SUPPORT_TYPES,
  measureId,
  validateOrganizerMeasures,
  type MeasureProblem,
  type MeasureProblemCode,
  type MeasureProblemParams,
  type MeasuresResult,
  type OrganizerMeasureInput,
} from './measures';
export {
  IMPORTED_SCENARIO_ID,
  SCENARIO_PROBLEM_CODES,
  buildImportedScenario,
  invalidSavedRowCount,
  type ImportedScenarioInput,
  type ImportedScenarioResult,
  type ScenarioProblem,
  type ScenarioProblemCode,
  type ScenarioProblemParams,
} from './scenario';
