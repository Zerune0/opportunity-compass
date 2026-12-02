/**
 * 主办方自己描述的项目（C2，纯函数）：在导入名单上做 What-if 时，主办方除了从目录里选机会，还可以描述自己办的项目。
 *
 * 为什么需要：目录里的真实机会目前都缺 cost.fee_usd 或 time_commitment.hours_per_week（官网没写清），
 * analyzeReachability 会把它们列为缺失信息，导入的学生在目录机会上永远不会是 reachable === true。
 * 主办方知道自己项目的这些事实，所以由表单逐项填写。
 *
 * buildOrganizerProgram(input, n) → 合格时给出 Opportunity，不合格时给出全部问题（代码 + 参数，不含英文句子；
 * 句子由界面层拼，做法同 lib/organizer-import/messages.ts）。规则：
 * - 表单问可达性分析要读的每一项事实，缺一项就报问题（不猜、不补默认值）：
 *   title（主办方自己的文字，原样保留，不能全是空白，最多 PROGRAM_TITLE_MAX_CHARS 个字符）、
 *   format（online / in_person / hybrid，必填）、fee_usd（美元，0 也是值，必填）、hours_per_week（必填）、
 *   requires_paid_travel（in_person / hybrid 必填；online 只能是 false 或不填）、
 *   city / state（in_person / hybrid 至少填一个——引擎的 isLocationUnclear 只看这两项，没有就把
 *   opportunity.location 列为缺失信息，所有学生都会是「未知」）、
 *   required_devices（必填；[] = 明确不需要任何设备，null = 没填）、grade_min / grade_max（可选，唯一的资格要求）。
 *   第一版不收公民身份、年龄、身份标签、需人工判断的要求，也不收准备项。
 * - 引擎会读、但表单不问的字段按下面填（每一项都写进交付报告，由 director 核对）：
 *   deadline = null（引擎按滚动 / 没有截止处理，不做「已过截止」与「截止前准备时间」检查；评估的是主办方自己
 *   正在办的项目）；preparation = []（没有必需准备项 → 准备小时与费用为 0）；
 *   online 时 requires_paid_travel = false（线上参与不需要差旅；引擎对线上项目本来就跳过交通判断），city / state 存 null；
 *   time_commitment.total_weeks / start_date / end_date = null（可达性不读）；team_requirement = null（障碍汇总的组队表记
 *   「没有记录」，不影响可达性）；category = 'other'、fields = []、summary = ''、organizer = ''（引擎不读）。
 * - 与目录里的机会区分开、绝不被当成已核实的真实机会：id 用保留前缀 `org-program-`（isOrganizerProgram）；
 *   is_sample = false（不是示例）、source_tier = 'user_posted'（由用户自己发布）、posted_by = null、
 *   official_url = ''、verified_on = ''、verified_by = ''（没有人核实过）。这样的组合**通不过** lib/validation 的
 *   validateOpportunity（user_posted 要求 is_sample = true；官网链接、核实日期、核实人必填）——这是有意的：
 *   契约里没有「主办方自述、未核实、又不是示例」的合法组合，它因此永远进不了目录（lib/data 只收通过校验的机会）。
 *   页面把它标成「你描述的项目，未核实」；scenario-utils 的 isPlaceholderOpportunity 对它永远返回 false。
 * - 它只存在于内存里的导入场景中，本模块不写目录、不写存储。
 * - 资格要求的 label / source_text 是机器代码 `org-program:grade`（不是英文句子；导入名单的报告不显示要求原文）。
 *
 * 纯函数、确定性：不读时钟、无随机、无 IO；不修改输入。
 */
import { checkEligibility } from '../eligibility';
import type { DeviceType, Opportunity, Requirement, Scenario } from '../types';
import { DEVICE_TYPES } from '../validation';
import { MIN_GROUP_SIZE } from './small-cells';

/** 主办方描述的项目的 id 前缀（保留，目录里的机会不得以它开头）。 */
export const ORGANIZER_PROGRAM_ID_PREFIX = 'org-program-';
/** 资格要求（年级）的 label / source_text：机器代码。 */
export const ORGANIZER_PROGRAM_GRADE_CODE = 'org-program:grade';

export const PROGRAM_TITLE_MAX_CHARS = 120;
export const PROGRAM_PLACE_MAX_CHARS = 60;
export const PROGRAM_FEE_MAX_USD = 100_000;
export const PROGRAM_HOURS_MAX = 168;
/** 年级范围：与 lib/validation.ts 的 GRADE_MIN / GRADE_MAX、导入模板 grade 列相同（1–17，见 lib/types GradeLevel）。 */
export const PROGRAM_GRADE_MIN = 1;
export const PROGRAM_GRADE_MAX = 17;
/** 回显非法值时最多保留的字符数（同导入页）。 */
const ECHO_MAX = 30;

export type OrganizerProgramFormat = 'online' | 'in_person' | 'hybrid';
export const ORGANIZER_PROGRAM_FORMATS: readonly OrganizerProgramFormat[] = ['online', 'in_person', 'hybrid'];

/** 表单的输入。null / 缺省 = 没填。 */
export interface OrganizerProgramInput {
  /** 项目名称（主办方自己的文字，原样保留）。 */
  title: string | null;
  format: OrganizerProgramFormat | null;
  /** 参加费用（美元）；0 = 免费。 */
  fee_usd: number | null;
  /** 参与期间每周需要的小时数。 */
  hours_per_week: number | null;
  /** 参加是否需要自费差旅。in_person / hybrid 必填；online 只能是 false 或不填。 */
  requires_paid_travel?: boolean | null;
  /** 城市（in_person / hybrid 与 state 至少填一个）。 */
  city?: string | null;
  /** 州 / 省（in_person / hybrid 与 city 至少填一个）。 */
  state?: string | null;
  /** 参加需要的设备；[] = 不需要任何设备；null = 没填。 */
  required_devices: readonly DeviceType[] | null;
  /** 可选：最低年级（1–17 的整数）。 */
  grade_min?: number | null;
  /** 可选：最高年级（1–17 的整数，不小于 grade_min）。 */
  grade_max?: number | null;
}

type NoParams = Record<string, never>;

/** 问题代码与参数。 */
export interface ProgramProblemParams {
  title_missing: NoParams;
  title_too_long: { max_chars: number };
  format_missing: NoParams;
  format_invalid: NoParams;
  fee_missing: NoParams;
  fee_invalid: { max: number };
  hours_missing: NoParams;
  hours_invalid: { max: number };
  /** in_person / hybrid 没说是否需要自费差旅。 */
  travel_missing: NoParams;
  /** online 却说需要自费差旅（引擎对线上项目不看交通，会被悄悄忽略，所以拒绝）。 */
  travel_with_online: NoParams;
  /** in_person / hybrid 的城市和州都没填。 */
  place_missing: NoParams;
  place_too_long: { field: 'city' | 'state'; max_chars: number };
  devices_missing: NoParams;
  device_invalid: { value: string };
  grade_invalid: { field: 'grade_min' | 'grade_max'; min: number; max: number };
  grade_range_reversed: NoParams;
  /**
   * 项目的资格条件（年级范围）只留下少于 min 名名单里的学生（且确实排除了一些人）：这次不给任何结果
   * （programScopeProblems；不是 buildOrganizerProgram 报的，它不看名单）。
   */
  too_few_in_scope: { min: number };
}

export type ProgramProblemCode = keyof ProgramProblemParams;

const PROGRAM_PROBLEM_CODE_SET: Record<ProgramProblemCode, true> = {
  title_missing: true,
  title_too_long: true,
  format_missing: true,
  format_invalid: true,
  fee_missing: true,
  fee_invalid: true,
  hours_missing: true,
  hours_invalid: true,
  travel_missing: true,
  travel_with_online: true,
  place_missing: true,
  place_too_long: true,
  devices_missing: true,
  device_invalid: true,
  grade_invalid: true,
  grade_range_reversed: true,
  too_few_in_scope: true,
};

/** 全部代码（界面层的测试用它检查每个代码都有文字）。 */
export const PROGRAM_PROBLEM_CODES = Object.keys(PROGRAM_PROBLEM_CODE_SET) as ProgramProblemCode[];

/** 一条问题：field = 表单的哪一项。 */
export type ProgramProblem = {
  [C in ProgramProblemCode]: { field: keyof OrganizerProgramInput; code: C; params: ProgramProblemParams[C] };
}[ProgramProblemCode];

export type OrganizerProgramResult = { status: 'ok'; opportunity: Opportunity } | { status: 'invalid'; problems: ProgramProblem[] };

/** 第 n 个（1 起）主办方描述的项目的 id。 */
export function organizerProgramId(n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error(`organizerProgramId: n must be a positive integer (got ${String(n)})`);
  return `${ORGANIZER_PROGRAM_ID_PREFIX}${n}`;
}

/** 是不是主办方描述的项目（按保留的 id 前缀判断）。 */
export function isOrganizerProgram(o: { id?: unknown } | null | undefined): boolean {
  return o != null && typeof o.id === 'string' && o.id.startsWith(ORGANIZER_PROGRAM_ID_PREFIX);
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const charCount = (s: string) => Array.from(s).length;
const echo = (v: unknown) => Array.from(String(v)).slice(0, ECHO_MAX).join('');

/**
 * 校验表单并拼出 Opportunity（规则见文件头）。n = 第几个主办方描述的项目（1 起，决定 id）。
 * 不合格时列出全部问题（按表单字段顺序）。
 */
export function buildOrganizerProgram(input: OrganizerProgramInput, n: number = 1): OrganizerProgramResult {
  const id = organizerProgramId(n);
  const problems: ProgramProblem[] = [];
  const add = <C extends ProgramProblemCode>(field: keyof OrganizerProgramInput, code: C, params: ProgramProblemParams[C]) =>
    problems.push({ field, code, params } as ProgramProblem);

  // title：原样保留，只查不是全空白、不超长。
  const title = input.title;
  if (typeof title !== 'string' || title.trim() === '') add('title', 'title_missing', {});
  else if (charCount(title) > PROGRAM_TITLE_MAX_CHARS) add('title', 'title_too_long', { max_chars: PROGRAM_TITLE_MAX_CHARS });

  // format
  const format = input.format;
  if (format == null) add('format', 'format_missing', {});
  else if (!ORGANIZER_PROGRAM_FORMATS.includes(format)) add('format', 'format_invalid', {});
  const validFormat = format != null && ORGANIZER_PROGRAM_FORMATS.includes(format) ? format : null;
  const inPerson = validFormat === 'in_person' || validFormat === 'hybrid';

  // fee / hours：必填，0 也是值。
  if (input.fee_usd == null) add('fee_usd', 'fee_missing', {});
  else if (!isFiniteNumber(input.fee_usd) || input.fee_usd < 0 || input.fee_usd > PROGRAM_FEE_MAX_USD) {
    add('fee_usd', 'fee_invalid', { max: PROGRAM_FEE_MAX_USD });
  }
  if (input.hours_per_week == null) add('hours_per_week', 'hours_missing', {});
  else if (!isFiniteNumber(input.hours_per_week) || input.hours_per_week < 0 || input.hours_per_week > PROGRAM_HOURS_MAX) {
    add('hours_per_week', 'hours_invalid', { max: PROGRAM_HOURS_MAX });
  }

  // 差旅：线下 / 混合必填；线上只能是 false 或不填。
  const travel = input.requires_paid_travel;
  if (inPerson && typeof travel !== 'boolean') add('requires_paid_travel', 'travel_missing', {});
  if (validFormat === 'online' && travel === true) add('requires_paid_travel', 'travel_with_online', {});

  // 地点：线下 / 混合时城市、州至少一个（引擎只看这两项是否有字）。
  const place = (field: 'city' | 'state'): string | null => {
    const v = input[field];
    if (typeof v !== 'string' || v.trim() === '') return null;
    if (charCount(v) > PROGRAM_PLACE_MAX_CHARS) {
      add(field, 'place_too_long', { field, max_chars: PROGRAM_PLACE_MAX_CHARS });
      return null;
    }
    return v;
  };
  const city = place('city');
  const state = place('state');
  if (inPerson && city === null && state === null && !problems.some((p) => p.code === 'place_too_long')) {
    add('city', 'place_missing', {});
  }

  // 设备：必填，[] = 不需要任何设备；去重、按 DEVICE_TYPES 的顺序存。
  const devices = input.required_devices;
  let requiredDevices: DeviceType[] = [];
  if (devices == null) add('required_devices', 'devices_missing', {});
  else if (!Array.isArray(devices)) add('required_devices', 'device_invalid', { value: echo(devices) });
  else {
    const bad = devices.find((d) => !(DEVICE_TYPES as readonly string[]).includes(d as string));
    if (bad !== undefined) add('required_devices', 'device_invalid', { value: echo(bad) });
    else requiredDevices = DEVICE_TYPES.filter((d) => devices.includes(d));
  }

  // 年级（可选）：整数 1–17，最低不大于最高。
  const grade = (field: 'grade_min' | 'grade_max'): number | null | undefined => {
    const v = input[field];
    if (v == null) return null;
    if (!Number.isInteger(v) || (v as number) < PROGRAM_GRADE_MIN || (v as number) > PROGRAM_GRADE_MAX) {
      add(field, 'grade_invalid', { field, min: PROGRAM_GRADE_MIN, max: PROGRAM_GRADE_MAX });
      return undefined;
    }
    return v as number;
  };
  const gradeMin = grade('grade_min');
  const gradeMax = grade('grade_max');
  if (typeof gradeMin === 'number' && typeof gradeMax === 'number' && gradeMin > gradeMax) add('grade_min', 'grade_range_reversed', {});

  if (problems.length > 0) return { status: 'invalid', problems };

  const requirements: Requirement[] = [];
  if (typeof gradeMin === 'number' || typeof gradeMax === 'number') {
    const rule: Requirement = {
      id: 'req-grade',
      type: 'grade',
      label: ORGANIZER_PROGRAM_GRADE_CODE,
      hard: true,
      source_text: ORGANIZER_PROGRAM_GRADE_CODE,
    };
    if (typeof gradeMin === 'number') rule.min = gradeMin;
    if (typeof gradeMax === 'number') rule.max = gradeMax;
    requirements.push(rule);
  }

  const opportunity: Opportunity = {
    id,
    title: title as string,
    organizer: '',
    category: 'other',
    fields: [],
    summary: '',
    official_url: '',
    verified_on: '',
    verified_by: '',
    deadline: null,
    deadline_note: null,
    recurring_annually: null,
    location: {
      format: validFormat as OrganizerProgramFormat,
      country: null,
      state: inPerson ? state : null,
      city: inPerson ? city : null,
      note: null,
    },
    cost: {
      fee_usd: input.fee_usd as number,
      requires_travel_expense: inPerson ? (travel as boolean) : false,
      financial_aid_available: null,
      note: null,
    },
    time_commitment: { hours_per_week: input.hours_per_week as number, total_weeks: null, start_date: null, end_date: null, note: null },
    required_devices: requiredDevices,
    requirements,
    preparation: [],
    is_sample: false,
    source_tier: 'user_posted',
    posted_by: null,
    team_requirement: null,
  };
  return { status: 'ok', opportunity };
}

/**
 * 主办方自己的项目留下的学生够不够多（C2 评审：跨次查询相减）。主办方可以改第 1 步的年级范围，每改一次就是一次新的查询；
 * 把范围收窄到只剩几名学生，报告里的名单级总数就只关于这几个人，两次查询一比就能缩小到小组。所以：
 * 名单里对某个主办方项目**不是**「不符合资格」的学生（符合或无法判断）少于 MIN_GROUP_SIZE 名、而且这个项目确实排除了
 * 一些学生时，返回 too_few_in_scope（field = grade_min）；页面这次不计算、不显示任何结果。
 * 名单本身不到 MIN_GROUP_SIZE 名、项目又没有排除任何人时不算（那时所有数字本来就不显示）。
 * 只返回是否够，不返回留下了几个人（那个数本身就是小组人数）。目录里的机会不看（它们的条件不是主办方设的）。
 */
export function programScopeProblems(scenario: Scenario, minGroupSize: number = MIN_GROUP_SIZE): ProgramProblem[] {
  const problems: ProgramProblem[] = [];
  for (const o of scenario.opportunities) {
    if (!isOrganizerProgram(o)) continue;
    let inScope = 0;
    for (const s of scenario.students) {
      if (checkEligibility(s, o, { today: scenario.evaluation_date }).overall !== 'not_eligible') inScope += 1;
    }
    if (inScope < minGroupSize && inScope < scenario.students.length) {
      problems.push({ field: 'grade_min', code: 'too_few_in_scope', params: { min: minGroupSize } });
    }
  }
  return problems;
}
