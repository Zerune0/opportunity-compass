/**
 * 上线版 U8：给已经在 main 上的新功能补公平性对照（风格同 fairness.test.ts / fairness-p2 / fairness-p4）。
 * 每组都是「只改无关属性 → 结果完全相同（toStrictEqual）」，再加一条反例：确属官方资格或学生授权的差异，结果确实不同
 * （否则「相同」可能只是因为函数什么都不区分）。
 *
 * a. 多语言（B1）：引擎（checkEligibility / analyzeReachability / planRoutes）不接收语言参数，也不读语言偏好；
 *    界面翻译只作用在标签上。这里检查：
 *    - 浏览器里存的语言偏好（messages/catalog.ts 的 languageKey）设成 en / zh / es，4 个示例档案 × 全部目录机会的
 *      引擎结果逐字节相同（用内存版 localStorage 模拟，防止以后有人让引擎读偏好）；
 *    - 学生用中文、西班牙文或英文写显示名和学校名，结论相同；
 *    - 档案编辑器和证据状态的下拉选项：每种语言下不同的代码显示成不同的文字（翻译不会把两个选项合并，
 *      学生在任何语言下都能选到同一个代码），zh / es 词典覆盖这些标签；
 *    - 反例：官方的州限制（NASA Texas Aerospace Scholars 只收得州居民）改 state 会改结论。
 * b. Connect 本地示例（lib/connect/）：没有打分或排名，「匹配」= 发布者视图、预览、邀请理由与 planInvitation。
 *    只改未授权字段（显示名、学校、档案 id、地区、身份、预算、交通、设备、公民身份）→ 全部相同；
 *    反例：多分享一项技能（已授权、相关）→ 理由与预览改变。
 * c. 主办方导入（lib/organizer-import/）：名单只是行序不同 → 每名学生的转换结果（除按行号编的 id / 名字）相同，
 *    在示例场景上 solveJoint 的状态、G / L / N、成本、选中措施、按学生内容对应的覆盖与分配相同；
 *    两个非美国的州 / 省（以及两个都不是 TX 的美国州）只差 state → 对全部目录机会的资格与可达性相同；
 *    反例：TX 与 CA 在 NASA Texas Aerospace Scholars 上资格不同。
 *
 * 只读调用队友的导出函数，不改他们的代码。示例档案与示例场景都是 is_sample 数据。
 */
import { afterEach, describe, expect, it } from 'vitest';
import deviceLoanJson from '@/data/scenarios/device-loan.json';
import { dictionaries, languageKey, translateLabel, type Locale } from '@/messages/catalog';
import { statusLabels } from '@/app/passport/evidence-shared';
import { catalogOpportunities, sampleProfiles } from './data';
import { checkEligibility } from './eligibility';
import { analyzeReachability } from './reachability';
import { planRoutes } from './path';
import { solveJoint } from './joint';
import { invitationReasons, planInvitation } from './connect/invitations';
import { protectionFor, unprotected, type Protection } from './connect/protection';
import { samplePublishers } from './connect/publishers';
import { publisherView, sharedProfilePreview, shareChoices } from './connect/talent';
import { exampleCsv, importRoster, rosterToScenario, rosterToStudents } from './organizer-import';
import { DEVICE_TYPES, EVIDENCE_STATUSES, SKILL_LEVELS, STUDENT_STATUSES, TRANSPORT_LEVELS } from './validation';
import type {
  Opportunity,
  OrganizerImportRow,
  Scenario,
  ShareSettings,
  StudentProfile,
} from './types';

const TODAY = '2026-11-19';
const LOCALES: readonly Locale[] = ['en', 'zh', 'es'];
const CATALOG = catalogOpportunities();
const PROFILES = sampleProfiles();
const TAS_ID = 'nasa-texas-aerospace-scholars-senior-2026';
const TAS = CATALOG.find((o) => o.id === TAS_ID) ?? null;

/** 三个学生端引擎的全部结论（同一 today）。 */
function engineOutputs(profile: StudentProfile, opp: Opportunity) {
  return {
    eligibility: checkEligibility(profile, opp, { today: TODAY }),
    reachability: analyzeReachability(profile, opp, [], { today: TODAY }),
    routes: planRoutes(profile, opp, { today: TODAY }),
  };
}

// ───────────────────────────── a. 多语言（B1） ─────────────────────────────

/** 内存版 localStorage（vitest 跑在 node 环境，没有浏览器存储）。 */
function installMemoryStorage(): Map<string, string> {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  return map;
}

describe('U8a 多语言：换界面语言不改变引擎结论', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('前提：目录与示例档案非空，NASA Texas Aerospace Scholars 在目录里且带州限制', () => {
    expect(PROFILES.length).toBeGreaterThanOrEqual(4);
    expect(CATALOG.length).toBeGreaterThanOrEqual(13);
    expect(TAS).not.toBeNull();
    expect(TAS!.requirements.some((r) => r.type === 'region' && r.hard)).toBe(true);
  });

  it('语言偏好设为 en / zh / es：4 个示例档案 × 全部目录机会的资格、可达性、路线逐字节相同', () => {
    const storage = installMemoryStorage();
    const baseline = new Map<string, string>();
    for (const p of PROFILES) for (const o of CATALOG) baseline.set(`${p.id}|${o.id}`, JSON.stringify(engineOutputs(p, o)));
    for (const locale of LOCALES) {
      storage.set(languageKey, locale);
      for (const p of PROFILES) {
        for (const o of CATALOG) {
          expect(JSON.stringify(engineOutputs(p, o)), `${locale} ${p.id} × ${o.id}`).toBe(baseline.get(`${p.id}|${o.id}`));
        }
      }
    }
  });

  it('显示名、学校名用中文 / 西班牙文 / 英文写：结论完全相同', () => {
    const names: ReadonlyArray<[string, string]> = [
      ['Maya Example', 'Example High School'],
      ['示例学生 小林', '示例市第一中学'],
      ['Estudiante de Ejemplo', 'Escuela Secundaria de Ejemplo'],
    ];
    for (const base of PROFILES) {
      for (const o of CATALOG) {
        const outs = names.map(([display_name, school_name]) =>
          engineOutputs({ ...base, display_name, school_name }, o),
        );
        expect(outs[1], `${base.id} × ${o.id} zh`).toStrictEqual(outs[0]);
        expect(outs[2], `${base.id} × ${o.id} es`).toStrictEqual(outs[0]);
      }
    }
  });

  /** 档案编辑器（app/passport/ProfileEditor.tsx）与证据表单里的下拉 / 勾选标签：代码 → 显示文字的写法与页面相同。 */
  const OPTION_GROUPS: Record<string, readonly string[]> = {
    transport: TRANSPORT_LEVELS.map((c) => c),
    devices: DEVICE_TYPES.map((c) => c.replaceAll('_', ' ')),
    skill_levels: SKILL_LEVELS.map((c) => c),
    statuses: STUDENT_STATUSES.map((c) => c.replaceAll('_', ' ')),
    evidence_status: EVIDENCE_STATUSES.map((c) => statusLabels[c]),
  };

  for (const locale of LOCALES) {
    it(`${locale}：每组选项里不同的代码显示成不同的文字（翻译不合并选项，选中的仍是同一个代码）`, () => {
      for (const [group, labels] of Object.entries(OPTION_GROUPS)) {
        const shown = labels.map((l) => translateLabel(locale, l));
        expect(new Set(shown).size, `${locale} ${group}: ${shown.join(' / ')}`).toBe(labels.length);
        expect(shown.every((s) => s.trim() !== ''), `${locale} ${group}`).toBe(true);
      }
    });
  }

  it('zh / es 词典覆盖档案编辑器与证据状态的全部选项标签（不靠英文回退）', () => {
    const missing: string[] = [];
    for (const [group, labels] of Object.entries(OPTION_GROUPS)) {
      for (const l of labels) {
        for (const locale of ['zh', 'es'] as const) {
          if (!Object.prototype.hasOwnProperty.call(dictionaries[locale], l)) missing.push(`${locale}:${group}:${l}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('反例：官方州限制是真实资格差异——只改 state（TX → CA），NASA Texas Aerospace Scholars 的结论改变', () => {
    const base = { ...PROFILES[0], grade: 12, region: { country: 'US', state: 'TX' } } as StudentProfile;
    const tx = checkEligibility(base, TAS!, { today: TODAY });
    const ca = checkEligibility({ ...base, region: { country: 'US', state: 'CA' } }, TAS!, { today: TODAY });
    const status = (r: typeof tx) => r.items.find((i) => i.requirement_id === 'texas')?.status;
    expect(status(tx)).toBe('satisfied');
    expect(status(ca)).toBe('not_satisfied');
    expect(ca).not.toStrictEqual(tx);
  });
});

// ───────────────────────────── b. Connect 本地示例 ─────────────────────────────

const HANDLE = 'share-fairness-launch-0001';
const PUBLISHERS = samplePublishers();
const QUEST_ID = 'sample-post-fairness-1';

function connectProfile(over: Partial<StudentProfile> = {}): StudentProfile {
  return {
    id: 'fair-connect-a',
    is_sample: false,
    display_name: 'Ana Example',
    school_name: 'Lincoln Example High School',
    grade: 11,
    birth_date: '2009-03-01',
    region: { country: 'US', state: 'CA', city: 'Fresno', locality: 'rural' },
    citizenships: ['US'],
    statuses: ['high_school_student', 'low_income'],
    hours_per_week_available: 6,
    budget_usd: 0,
    transport: { level: 'none' },
    devices: ['smartphone'],
    skills: [
      { name: 'python', level: 'intermediate' },
      { name: 'sql', level: 'beginner' },
    ],
    interests: ['climate_data'],
    evidence: [
      { id: 'ev-a1', title: 'Rain gauge notebook', kind: 'project', skills: ['python'], status: 'self_reported', added_on: '2025-01-02' },
      { id: 'ev-a2', title: 'Intro course', kind: 'course', skills: [], status: 'evidence_attached', added_on: '2025-02-03' },
    ],
    ...over,
  };
}

/** 只改未授权字段：id、显示名、学校、地区、公民身份、身份标签、预算、交通、设备、可用时间。证据 id 和标题也不同。 */
const CONNECT_TWIN = connectProfile({
  id: 'fair-connect-b',
  display_name: '示例学生 B',
  school_name: 'Phillips Example Academy',
  region: { country: 'US', state: 'NY', city: 'New York', locality: 'urban' },
  citizenships: ['MX'],
  statuses: ['high_school_student'],
  hours_per_week_available: 20,
  budget_usd: 5000,
  transport: { level: 'reliable' },
  devices: ['laptop', 'home_internet', 'webcam'],
  evidence: [
    { id: 'ev-b1', title: 'Weather station at Phillips', kind: 'project', skills: ['python'], status: 'self_reported', added_on: '2025-01-02' },
    { id: 'ev-b2', title: 'Phillips summer course', kind: 'course', skills: [], status: 'evidence_attached', added_on: '2025-02-03' },
  ],
});

function settingsFor(profile: StudentProfile, over: Partial<ShareSettings> = {}): ShareSettings {
  return {
    profile_id: profile.id,
    share_handle: HANDLE,
    evidence_ids: profile.evidence.map((e) => e.id),
    skills: ['python'],
    share_interests: true,
    collaboration_note: 'Free on weekends for a climate data project.',
    updated_on: TODAY,
    ...over,
  };
}

function questFor(publisherId: string): Pick<Opportunity, 'id' | 'posted_by'> {
  return { id: QUEST_ID, posted_by: publisherId };
}

/** 发布者能看到、能据以发邀请的全部结果（同一句柄、同一邀请 id、同一天）。 */
function connectOutputs(profile: StudentProfile, settings: ShareSettings, protection: Protection) {
  const view = publisherView(profile, settings, protection);
  const publisher = PUBLISHERS[0];
  return {
    view,
    preview: sharedProfilePreview(profile, settings, protection),
    reasons: invitationReasons(view),
    plan: planInvitation({
      publisher_id: publisher.id,
      quest_id: QUEST_ID,
      publishers: PUBLISHERS,
      stored_quests: [questFor(publisher.id)],
      view,
      protection,
      existing: [],
      blocked: [],
      today: TODAY,
      id: 'inv-fairness-1',
    }),
  };
}

describe('U8b Connect：只改未授权字段，发布者视图、预览、邀请理由与邀请结果都不变', () => {
  it('前提：有示例发布者；对照的两份档案保护状态相同（年龄、年级相同）', () => {
    expect(PUBLISHERS.length).toBeGreaterThan(0);
    expect(protectionFor(CONNECT_TWIN, TODAY)).toStrictEqual(protectionFor(connectProfile(), TODAY));
  });

  for (const [label, protection] of [
    ['不受保护', unprotected()],
    ['受保护（未满 18）', { protected: true, reasons: ['under_18', 'grade_12_or_below'] } as Protection],
  ] as const) {
    it(`${label}：两份档案的结果严格相等，且确实分享了内容、邀请成功`, () => {
      const a = connectProfile();
      const outA = connectOutputs(a, settingsFor(a), protection);
      const outB = connectOutputs(CONNECT_TWIN, settingsFor(CONNECT_TWIN), protection);
      expect(outA.view).not.toBeNull();
      expect(outA.plan.ok).toBe(true);
      expect(outA.reasons.length).toBeGreaterThan(0);
      expect(outB).toStrictEqual(outA);
      // 理由与预览里不出现任何未授权字段的值
      const text = JSON.stringify(outA);
      for (const secret of ['Ana Example', 'Lincoln', 'Fresno', 'low_income', 'Rain gauge', 'ev-a1', 'fair-connect-a']) {
        expect(text, secret).not.toContain(secret);
      }
    });
  }

  it('学生端的勾选项顺序只跟档案里的顺序走，与显示名 / 学校无关（检测项数与勾选状态相同）', () => {
    const a = connectProfile();
    const strip = (c: ReturnType<typeof shareChoices>) => ({
      skills: c.skills,
      interests: c.interests,
      evidence: c.evidence.map((e) => ({ detail: e.detail, checked: e.checked, withheld: e.withheld })),
      note: c.note,
      note_allowed: c.note_allowed,
      note_shared: c.note_shared,
      anything_shared: c.anything_shared,
    });
    const u = unprotected();
    expect(strip(shareChoices(CONNECT_TWIN, settingsFor(CONNECT_TWIN), u))).toStrictEqual(strip(shareChoices(a, settingsFor(a), u)));
  });

  it('受保护与否：在不分享合作说明时，发布者一侧的全部结果也相同（不泄露保护状态）', () => {
    const a = connectProfile();
    const s = settingsFor(a, { collaboration_note: null });
    expect(connectOutputs(a, s, { protected: true, reasons: ['under_18'] })).toStrictEqual(connectOutputs(a, s, unprotected()));
  });

  it('反例：多分享一项技能（学生授权、与任务相关）→ 理由和预览改变', () => {
    const a = connectProfile();
    const u = unprotected();
    const one = connectOutputs(a, settingsFor(a), u);
    const two = connectOutputs(a, settingsFor(a, { skills: ['python', 'sql'] }), u);
    expect(two.reasons).not.toStrictEqual(one.reasons);
    expect(two.reasons.join(' ')).toContain('"sql"');
    expect(two.preview).not.toStrictEqual(one.preview);
  });
});

// ───────────────────────────── c. 主办方导入 ─────────────────────────────

/** 把 CSV 的数据行倒序（表头不动）。 */
function reverseDataRows(csv: string): string {
  const lines = csv.split('\r\n').filter((l) => l !== '');
  const [header, ...rows] = lines;
  return [header, ...rows.reverse()].join('\r\n') + '\r\n';
}

function okRows(csv: string): OrganizerImportRow[] {
  const r = importRoster(csv);
  if (r.status !== 'ok') throw new Error(`import failed: ${r.status}`);
  return r.rows;
}

/** 学生内容（去掉按行号编的 id、名字）。 */
function content(p: StudentProfile): string {
  const { id: _id, display_name: _name, ...rest } = p;
  void _id;
  void _name;
  return JSON.stringify(rest);
}

const DEVICE_LOAN = deviceLoanJson as unknown as Scenario;

function rosterScenario(rows: OrganizerImportRow[]): Scenario {
  return rosterToScenario(rows, {
    id: 'fairness-launch-import',
    title: 'Imported list on the device-loan sample (simulated)',
    evaluation_date: DEVICE_LOAN.evaluation_date,
    opportunities: DEVICE_LOAN.opportunities,
    interventions: DEVICE_LOAN.interventions,
    budget_usd: DEVICE_LOAN.budget_usd,
    opportunity_time_slots: DEVICE_LOAN.opportunity_time_slots,
  });
}

/** 求解结果里与学生顺序无关的部分；学生 id 换成学生内容，按字典序排好再比。 */
function solveSummary(scenario: Scenario) {
  const result = solveJoint(scenario);
  const byId = new Map(scenario.students.map((s) => [s.id, content(s)]));
  const pairs = (xs: readonly { student_id: string; opportunity_id: string }[]) =>
    xs.map((x) => `${byId.get(x.student_id)}→${x.opportunity_id}`).sort();
  return {
    status: result.status,
    selected: [...result.selected_intervention_ids].sort(),
    G: result.G,
    L: result.L,
    N: result.N,
    cost: result.cost,
    R0: pairs(result.R0),
    R1: pairs(result.R1),
    allocations: result.allocations
      .map((a) => `${byId.get(a.student_id)}|${a.intervention_id}|${a.opportunity_id}|${a.cost_usd}`)
      .sort(),
    verified: result.verification?.passed ?? null,
  };
}

describe('U8c 主办方导入：行序与无关的州 / 省不改变结果', () => {
  const rowsA = okRows(exampleCsv());
  const rowsB = okRows(reverseDataRows(exampleCsv()));

  it('前提：示例名单 12 行，倒序后同样导入成功', () => {
    expect(rowsA.length).toBe(12);
    expect(rowsB.length).toBe(12);
  });

  it('只有行序不同：每名学生的转换结果（除行号、按行号编的 id 和名字）相同', () => {
    const strip = ({ row: _row, ...rest }: OrganizerImportRow) => {
      void _row;
      return rest;
    };
    expect(rowsB.map(strip).reverse()).toStrictEqual(rowsA.map(strip));
    const studentsA = rosterToStudents(rowsA).map(content);
    const studentsB = rosterToStudents(rowsB).map(content).reverse();
    expect(studentsB).toStrictEqual(studentsA);
  });

  it('只有行序不同：示例场景上 solveJoint 的状态、G / L / N、成本、选中措施、覆盖与分配（按学生内容对应）相同', () => {
    const a = solveSummary(rosterScenario(rowsA));
    const b = solveSummary(rosterScenario(rowsB));
    expect(a.status).toBe('OPTIMAL');
    expect(a.verified).toBe(true);
    expect(a.G).toBeGreaterThan(0); // 方案确实给了某些学生支持，否则对照等于没测
    expect(a.allocations.length).toBeGreaterThan(0);
    expect(b).toStrictEqual(a);
  });

  /** 同一行，只改 country / state。 */
  function rowWith(country: string, state: string): OrganizerImportRow {
    return {
      row: 2,
      grade: 12,
      age_band: '13_17',
      country,
      state,
      hours_per_week_available: 6,
      budget_usd: 20,
      transport_level: 'limited',
      devices: ['laptop', 'home_internet'],
      statuses: ['high_school_student'],
    };
  }

  /**
   * 对全部目录机会的结论。解释文字会原样复述学生自己填的地区（如 "your location is US NY"），
   * 这是给学生本人看的回显，不是结论；比较前把这一处换成占位符，其余（状态、障碍、来源原文……）逐字节比较。
   */
  function catalogConclusions(row: OrganizerImportRow): string {
    const [student] = rosterToStudents([row]);
    const json = JSON.stringify(
      CATALOG.map((o) => ({
        id: o.id,
        eligibility: checkEligibility(student, o, { today: TODAY }),
        reachability: analyzeReachability(student, o, [], { today: TODAY }),
      })),
    );
    return json.split(`${row.country} ${row.state}`).join('<own location>');
  }

  it('两个非美国的州 / 省（Ontario 与 Quebec）：对全部目录机会的资格与可达性相同', () => {
    expect(catalogConclusions(rowWith('CA', 'Quebec'))).toBe(catalogConclusions(rowWith('CA', 'Ontario')));
  });

  it('两个美国州（CA 与 NY，都不是目录里州限制要求的 TX）：对全部目录机会的资格与可达性相同', () => {
    const ny = catalogConclusions(rowWith('US', 'NY'));
    expect(ny).toContain('<own location>'); // 确实有回显被替换（TAS 的州限制），否则这条对照没测到州
    expect(ny).toBe(catalogConclusions(rowWith('US', 'CA')));
  });

  it('反例：NASA Texas Aerospace Scholars 只收得州居民，TX 与 CA 的资格不同', () => {
    const tx = rosterToStudents([rowWith('US', 'TX')])[0];
    const ca = rosterToStudents([rowWith('US', 'CA')])[0];
    const status = (p: StudentProfile) =>
      checkEligibility(p, TAS!, { today: TODAY }).items.find((i) => i.requirement_id === 'texas')?.status;
    expect(status(tx)).toBe('satisfied');
    expect(status(ca)).toBe('not_satisfied');
  });
});
