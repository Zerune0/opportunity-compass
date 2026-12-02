/**
 * 主办方描述的项目：表单校验（代码 + 参数）、拼出的 Opportunity、与目录机会的区分，以及可达性分析读到的每一项都有值
 * （有齐信息的学生不靠任何措施也能可达，借设备 / 交通补助 / 免费用能化解对应的障碍，缺一项信息的学生是「未知」）。
 */
import { describe, expect, it } from 'vitest';
import catalogJson from '@/data/opportunities.json';
import { analyzeReachability } from '../reachability';
import { validateOpportunity } from '../validation';
import type { ResourceGrant, StudentProfile } from '../types';
import {
  ORGANIZER_PROGRAM_ID_PREFIX,
  PROGRAM_PROBLEM_CODES,
  buildOrganizerProgram,
  isOrganizerProgram,
  organizerProgramId,
  type OrganizerProgramInput,
} from './organizer-program';
import { isPlaceholderOpportunity } from './scenario-utils';
import { PROGRAM_INPUT } from './testing/imported-fixtures';

const EVAL = '2026-12-01';

function built(input: OrganizerProgramInput = PROGRAM_INPUT, n = 1) {
  const r = buildOrganizerProgram(input, n);
  if (r.status !== 'ok') throw new Error(JSON.stringify(r.problems));
  return r.opportunity;
}

const codes = (input: Partial<OrganizerProgramInput>) => {
  const r = buildOrganizerProgram({ ...PROGRAM_INPUT, ...input });
  return r.status === 'ok' ? [] : r.problems.map((p) => p.code);
};

const student = (overrides: Partial<StudentProfile> = {}): StudentProfile => ({
  id: 'imp-001',
  is_sample: false,
  display_name: 'Imported student 1',
  grade: 10,
  region: { country: 'US', state: 'CA' },
  citizenships: null,
  statuses: ['high_school_student'],
  hours_per_week_available: 10,
  budget_usd: 100,
  transport: { level: 'reliable' },
  devices: ['laptop', 'smartphone'],
  skills: null,
  evidence: [],
  interests: null,
  ...overrides,
});

const grant = (type: ResourceGrant['type'], extra: Partial<ResourceGrant> = {}): ResourceGrant => ({
  id: `g-${type}`,
  student_id: 'imp-001',
  opportunity_id: organizerProgramId(1),
  type,
  status: 'approved',
  provider: 'imported-list',
  ...extra,
});

describe('buildOrganizerProgram：拼出的机会', () => {
  it('表单的每一项原样进对应字段；引擎会读、表单不问的字段按文件头写的值填', () => {
    const o = built();
    expect(o).toEqual({
      id: 'org-program-1',
      title: 'Saturday robotics lab',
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
      location: { format: 'in_person', country: null, state: 'CA', city: 'Sacramento', note: null },
      cost: { fee_usd: 40, requires_travel_expense: false, financial_aid_available: null, note: null },
      time_commitment: { hours_per_week: 4, total_weeks: null, start_date: null, end_date: null, note: null },
      required_devices: ['laptop'],
      requirements: [{ id: 'req-grade', type: 'grade', label: 'org-program:grade', hard: true, source_text: 'org-program:grade', min: 9, max: 12 }],
      preparation: [],
      is_sample: false,
      source_tier: 'user_posted',
      posted_by: null,
      team_requirement: null,
    });
  });

  it('标题原样保留（不去空白、不改大小写）；不填年级就没有资格要求；只填一侧只限一侧', () => {
    expect(built({ ...PROGRAM_INPUT, title: '  My Lab  ' }).title).toBe('  My Lab  ');
    expect(built({ ...PROGRAM_INPUT, grade_min: null, grade_max: null }).requirements).toEqual([]);
    expect(built({ ...PROGRAM_INPUT, grade_min: null, grade_max: 12 }).requirements[0]).toMatchObject({ type: 'grade', max: 12 });
    expect('min' in built({ ...PROGRAM_INPUT, grade_min: null, grade_max: 12 }).requirements[0]).toBe(false);
  });

  it('线上项目：不需要差旅（false），不存城市 / 州；设备 [] = 不需要任何设备；设备去重并按固定顺序存', () => {
    const o = built({ ...PROGRAM_INPUT, format: 'online', requires_paid_travel: null, city: 'X', state: 'Y', required_devices: [] });
    expect(o.location).toEqual({ format: 'online', country: null, state: null, city: null, note: null });
    expect(o.cost.requires_travel_expense).toBe(false);
    expect(o.required_devices).toEqual([]);
    expect(built({ ...PROGRAM_INPUT, required_devices: ['webcam', 'laptop', 'webcam'] }).required_devices).toEqual(['laptop', 'webcam']);
  });

  it('id 用保留前缀，第 n 个是 org-program-n；n 不是正整数时抛错', () => {
    expect(built(PROGRAM_INPUT, 3).id).toBe('org-program-3');
    expect(() => buildOrganizerProgram(PROGRAM_INPUT, 0)).toThrow();
    expect(() => organizerProgramId(1.5)).toThrow();
  });

  it('不修改输入', () => {
    const input: OrganizerProgramInput = { ...PROGRAM_INPUT, required_devices: ['laptop', 'webcam'] };
    const before = JSON.stringify(input);
    built(input).required_devices.push('tablet');
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('buildOrganizerProgram：问题（代码 + 参数，不补默认值）', () => {
  it('必填项没填 → 各自的 *_missing；0 是值', () => {
    expect(codes({ title: null })).toEqual(['title_missing']);
    expect(codes({ title: '   ' })).toEqual(['title_missing']);
    expect(codes({ format: null })).toEqual(['format_missing']);
    expect(codes({ fee_usd: null })).toEqual(['fee_missing']);
    expect(codes({ hours_per_week: null })).toEqual(['hours_missing']);
    expect(codes({ required_devices: null })).toEqual(['devices_missing']);
    expect(codes({ requires_paid_travel: null })).toEqual(['travel_missing']);
    expect(codes({ fee_usd: 0, hours_per_week: 0 })).toEqual([]);
  });

  it('线下 / 混合要城市或州；线上说需要差旅是矛盾', () => {
    expect(codes({ city: null, state: null })).toEqual(['place_missing']);
    expect(codes({ format: 'hybrid', city: ' ', state: null })).toEqual(['place_missing']);
    expect(codes({ city: null, state: 'CA' })).toEqual([]);
    expect(codes({ format: 'online', requires_paid_travel: true })).toEqual(['travel_with_online']);
  });

  it('超长、超范围、非法值', () => {
    const r = buildOrganizerProgram({
      ...PROGRAM_INPUT,
      title: 'x'.repeat(121),
      format: 'remote' as never,
      fee_usd: -1,
      hours_per_week: 200,
      city: 'c'.repeat(61),
      required_devices: ['laptop', 'jetpack' as never],
      grade_min: 0,
      grade_max: 12.5,
    });
    expect(r.status).toBe('invalid');
    if (r.status !== 'invalid') return;
    expect(r.problems).toEqual([
      { field: 'title', code: 'title_too_long', params: { max_chars: 120 } },
      { field: 'format', code: 'format_invalid', params: {} },
      { field: 'fee_usd', code: 'fee_invalid', params: { max: 100000 } },
      { field: 'hours_per_week', code: 'hours_invalid', params: { max: 168 } },
      { field: 'city', code: 'place_too_long', params: { field: 'city', max_chars: 60 } },
      { field: 'required_devices', code: 'device_invalid', params: { value: 'jetpack' } },
      { field: 'grade_min', code: 'grade_invalid', params: { field: 'grade_min', min: 1, max: 17 } },
      { field: 'grade_max', code: 'grade_invalid', params: { field: 'grade_max', min: 1, max: 17 } },
    ]);
  });

  it('最低年级大于最高年级', () => {
    expect(codes({ grade_min: 12, grade_max: 9 })).toEqual(['grade_range_reversed']);
  });

  it('问题里只有代码与参数，没有英文句子；代码清单与类型一致', () => {
    const r = buildOrganizerProgram({ ...PROGRAM_INPUT, title: null, fee_usd: null });
    expect(r.status === 'invalid' && r.problems.every((p) => Object.keys(p).sort().join() === 'code,field,params')).toBe(true);
    expect(new Set(PROGRAM_PROBLEM_CODES).size).toBe(PROGRAM_PROBLEM_CODES.length);
    expect(PROGRAM_PROBLEM_CODES).toContain('travel_with_online');
  });
});

describe('与目录机会区分开，绝不当作已核实的真实机会', () => {
  it('isOrganizerProgram 只认保留前缀；目录里没有任何机会用这个前缀', () => {
    expect(isOrganizerProgram(built())).toBe(true);
    expect(isOrganizerProgram({ id: 'nasa-sees-2027' })).toBe(false);
    expect(isOrganizerProgram(null)).toBe(false);
    for (const o of catalogJson as unknown as { id: string }[]) expect(o.id.startsWith(ORGANIZER_PROGRAM_ID_PREFIX), o.id).toBe(false);
  });

  it('不标「示例 / 占位」：isPlaceholderOpportunity 为 false，哪怕主办方的标题里有 Placeholder', () => {
    expect(isPlaceholderOpportunity(built())).toBe(false);
    expect(isPlaceholderOpportunity(built({ ...PROGRAM_INPUT, title: 'Placeholder session' }))).toBe(false);
    // 同样的标题放在不是主办方项目的机会上，仍按原规则算占位。
    expect(isPlaceholderOpportunity({ id: 'x', title: 'Placeholder session', is_sample: false })).toBe(true);
  });

  it('通不过 validateOpportunity（没有官网链接、核实日期、核实人；user_posted 又不是示例）——永远进不了目录', () => {
    const problems = validateOpportunity(built()).join('\n');
    for (const field of ['official_url', 'verified_on', 'verified_by', 'is_sample']) expect(problems).toContain(field);
  });
});

describe('可达性分析读到的每一项都有值', () => {
  const opp = built();
  const reach = (s: StudentProfile, grants: ResourceGrant[] = []) => analyzeReachability(s, opp, grants, { today: EVAL });

  it('信息齐全、没有障碍的学生不靠任何措施就是可达（没有缺失信息）', () => {
    const r = reach(student());
    expect(r.missing_info).toEqual([]);
    expect(r.reachable).toBe(true);
  });

  it('线上、免费、不要设备的项目：预算、交通都不需要', () => {
    const online = built({ ...PROGRAM_INPUT, format: 'online', requires_paid_travel: null, fee_usd: 0, required_devices: [] });
    const r = analyzeReachability(student({ budget_usd: null, transport: null, devices: null }), online, [], { today: EVAL });
    expect([r.reachable, r.missing_info]).toEqual([true, []]);
  });

  it('借设备 / 交通补助 / 免报名费各自化解对应的障碍', () => {
    const noLaptop = student({ devices: ['smartphone'] });
    expect(reach(noLaptop).reachable).toBe(false);
    expect(reach(noLaptop, [grant('device', { device: 'laptop' })]).reachable).toBe(true);

    const noTransport = student({ transport: { level: 'none' } });
    expect(reach(noTransport).reachable).toBe(false);
    expect(reach(noTransport, [grant('transport_subsidy', { amount_usd: 25 })]).reachable).toBe(true);

    const noMoney = student({ budget_usd: 0 });
    expect(reach(noMoney).reachable).toBe(false);
    expect(reach(noMoney, [grant('fee_waiver', { amount_usd: null })]).reachable).toBe(true);
  });

  it('需要自费差旅的线下项目：交通可靠也有交通障碍，交通补助化解', () => {
    const travel = built({ ...PROGRAM_INPUT, requires_paid_travel: true });
    expect(analyzeReachability(student(), travel, [], { today: EVAL }).reachable).toBe(false);
    expect(analyzeReachability(student(), travel, [grant('transport_subsidy')], { today: EVAL }).reachable).toBe(true);
  });

  it('学生缺一项需要的信息 → 未知（null），措施也不会让它变成可达', () => {
    for (const blank of [{ devices: null }, { budget_usd: null }, { transport: null }, { hours_per_week_available: null }, { grade: null }]) {
      const s = student(blank as Partial<StudentProfile>);
      expect(reach(s).reachable, JSON.stringify(blank)).toBeNull();
      const all = [grant('device', { device: 'laptop' }), grant('transport_subsidy'), grant('fee_waiver', { amount_usd: null })];
      expect(reach(s, all).reachable, JSON.stringify(blank)).toBeNull();
    }
  });
});
