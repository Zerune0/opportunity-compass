/**
 * 导入名单上的**名单级总数**的小组保护（C2 评审「小组从总数里漏出来」）。纯函数、确定性；只给 ./whatif-imported 用。
 *
 * 规则（CONTRACT ⑧）：任何 1–9 名学生的组都不显示数字，它的补集（名单里其余的学生）也一样。以前名单级的总数
 * （方案前后可达 R0 / R1、新增 G、失去 L、净值 N、每项措施服务的人数、名额占用、成本）总是照常显示，于是
 * 「50 名学生里 3 人可达」时 R0 = 3，「4 人缺笔记本」时 G = 4、服务人数 = 4，而表里对应的格子是隐藏的。
 *
 * 做法：这些总数和表格格子一样放进 ./small-cells 的 protectTable，按背后的**不同学生**判断，并和已经决定好的
 * 上一层（障碍汇总的格子；基线对比时再加 What-if 的总数）放在同一张表里：
 * - 上一层已显示的格子在这里是已知的（'fixed'），已不显示的在这里也不显示（forcedSuppressed）。
 * - 每个总数是一格（'cell'）；它的补集是一个余数（'hidden'）：全部对 = R1 + 仍未覆盖、全部对 = G + 余数、
 *   R1 = R0∩R1（余数）+ G、R0 = R0∩R1 + L、全部学生 = 服务的学生 + 余数……所以「n 与 名单 − n 都是 0 或不少于 10」。
 * - 两格背后是完全相同的一批对（或学生）时，加一条「新格 = 旧格」：一格不显示，另一格就不能显示同一个数
 *   （例：障碍表里「设备」一行隐藏了 4，G 也是同样 4 个对，就不能显示 G = 4）。只有一个机会时，对与学生一一对应，
 *   按学生计的格子（服务人数）也和按对计的格子比较。
 * - 名单不到 MIN_GROUP_SIZE 名学生时，所有总数都不显示（学生数、对数、机会数——名单本身的大小——除外）。
 * 成本由调用方按结论处理：措施的「每人成本」= 服务人数 × 单价，服务人数不显示时它（与小计、方案的总成本、余额）也不显示。
 *
 * 局限与 ./small-cells 相同（启发式的互补抑制）；跨多次查询（改第 1 步的设置后重新计算）相减不在这里处理，见 CONTRACT ⑧。
 */
import type { Allocation, CoveragePair, Scenario } from '../types';
import { BARRIER_ALL_PAIRS_CELL } from './barrier-report-imported';
import { protectTable, type ProtectionCell, type ProtectionRelation } from './small-cells';

/** 一层保护的结论：格子、关系与不显示的格子（下一层在它上面加格子）。 */
export interface ProtectionLayer {
  cells: readonly ProtectionCell[];
  relations: readonly ProtectionRelation[];
  suppressed: ReadonlySet<string>;
}

/** 全部学生（'fixed'，按学生计的关系的总数）。 */
export const ALL_STUDENTS_CELL = 'students';

/** 集合的指纹（判断两格是否同一批对 / 学生时先比它，再逐个比）。 */
function fingerprint(set: ReadonlySet<number>): string {
  let sum = 0;
  let mix = 0;
  for (const x of set) {
    sum += x;
    mix = (mix + Math.imul(x + 1, 2654435761)) | 0;
  }
  return `${set.size}:${sum}:${mix}`;
}

function sameSet(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

type Unit = 'pairs' | 'students';

/**
 * 在上一层的结论上建一张新表。上一层的格子：已显示 → 'fixed'；不显示 → 仍是 'cell' 且一开始就不显示。
 * pairSetsOfBase：上一层按对计的格子背后的对（用来发现「同一批对」）；studentSetsOfBase 同理（按学生计的格子）。
 */
export class TotalsTable {
  private readonly cells = new Map<string, ProtectionCell>();
  private readonly relations: ProtectionRelation[] = [];
  private readonly forced: Set<string>;
  private readonly sets = new Map<string, { unit: Unit; set: ReadonlySet<number> }>();
  private readonly byPrint = new Map<string, string[]>();
  readonly nOpp: number;
  readonly nStudents: number;
  private readonly studentIndex: Map<string, number>;
  private readonly oppIndex: Map<string, number>;

  constructor(
    readonly scenario: Scenario,
    base: ProtectionLayer,
    baseSets: ReadonlyMap<string, { unit: Unit; set: ReadonlySet<number> }>,
  ) {
    this.nOpp = scenario.opportunities.length;
    this.nStudents = scenario.students.length;
    this.studentIndex = new Map(scenario.students.map((s, k) => [s.id, k]));
    this.oppIndex = new Map(scenario.opportunities.map((o, k) => [o.id, k]));
    for (const c of base.cells) {
      this.cells.set(c.id, c.role === 'cell' && !base.suppressed.has(c.id) ? { ...c, role: 'fixed' } : c);
    }
    this.relations.push(...base.relations);
    this.forced = new Set(base.suppressed);
    for (const [id, entry] of baseSets) this.remember(id, entry.unit, entry.set);
    if (!this.cells.has(ALL_STUDENTS_CELL)) {
      const all = new Set<number>();
      for (let k = 0; k < this.nStudents; k++) all.add(k);
      this.cells.set(ALL_STUDENTS_CELL, { id: ALL_STUDENTS_CELL, role: 'fixed', students: all });
      this.remember(ALL_STUDENTS_CELL, 'students', all);
    }
  }

  /** 只有一个机会时，对的编号就是学生的编号：两种单位放在一起比较。 */
  private key(unit: Unit, set: ReadonlySet<number>): string {
    return `${this.nOpp === 1 ? 'pairs' : unit}|${fingerprint(set)}`;
  }

  private remember(id: string, unit: Unit, set: ReadonlySet<number>): void {
    this.sets.set(id, { unit, set });
    const k = this.key(unit, set);
    this.byPrint.set(k, [...(this.byPrint.get(k) ?? []), id]);
  }

  has(id: string): boolean {
    return this.cells.has(id);
  }

  setOf(id: string): ReadonlySet<number> | undefined {
    return this.sets.get(id)?.set;
  }

  pairIndexOf(p: CoveragePair): number | null {
    const s = this.studentIndex.get(p.student_id);
    const o = this.oppIndex.get(p.opportunity_id);
    return s === undefined || o === undefined ? null : s * this.nOpp + o;
  }

  pairsOf(list: readonly CoveragePair[]): Set<number> {
    const out = new Set<number>();
    for (const p of list) {
      const k = this.pairIndexOf(p);
      if (k !== null) out.add(k);
    }
    return out;
  }

  studentsOfAllocations(allocations: readonly Allocation[], interventionId: string): Set<number> {
    const out = new Set<number>();
    for (const a of allocations) {
      if (a.intervention_id !== interventionId) continue;
      const s = this.studentIndex.get(a.student_id);
      if (s !== undefined) out.add(s);
    }
    return out;
  }

  studentsOfPairs(pairs: Iterable<number>): Set<number> {
    const out = new Set<number>();
    for (const p of pairs) out.add(Math.floor(p / this.nOpp));
    return out;
  }

  allPairs(): Set<number> {
    const out = new Set<number>();
    for (let p = 0; p < this.nStudents * this.nOpp; p++) out.add(p);
    return out;
  }

  /**
   * 加一格。role 'cell' = 可能显示；'hidden' = 从不显示的余数。与已有的某格是同一批对 / 学生时，加「新格 = 旧格」。
   * id 已存在时抛错（调用方的程序错误）。
   */
  add(id: string, role: 'cell' | 'hidden', unit: Unit, set: ReadonlySet<number>): string {
    if (this.cells.has(id)) throw new Error(`TotalsTable: duplicate cell id "${id}"`);
    const students = unit === 'pairs' ? this.studentsOfPairs(set) : new Set(set);
    this.cells.set(id, { id, role, students });
    const same = (this.byPrint.get(this.key(unit, set)) ?? []).filter((other) => {
      const o = this.sets.get(other);
      return o !== undefined && sameSet(o.set, set);
    });
    if (same.length > 0) this.relations.push({ total: id, parts: [same[0]] });
    this.remember(id, unit, set);
    return id;
  }

  relate(total: string, parts: readonly string[]): void {
    this.relations.push({ total, parts: [...parts] });
  }

  /** total = parts + 余数（余数从不显示）；返回余数的 id。 */
  relateWithRest(name: string, total: string, parts: readonly string[]): string {
    const t = this.sets.get(total);
    if (t === undefined) throw new Error(`TotalsTable: no set for "${total}"`);
    const rest = new Set(t.set);
    for (const p of parts) for (const x of this.sets.get(p)?.set ?? []) rest.delete(x);
    const id = this.add(`rest:${name}`, 'hidden', t.unit, rest);
    this.relate(total, [...parts, id]);
    return id;
  }

  /** 做保护；返回这一层的结论（下一层可以在它上面再建表）与每格背后的集合。 */
  run(suppressAll: boolean): { layer: ProtectionLayer; sets: Map<string, { unit: Unit; set: ReadonlySet<number> }> } {
    const cells = [...this.cells.values()];
    const suppressed = protectTable(cells, this.relations, { suppressAll, forcedSuppressed: this.forced });
    return { layer: { cells, relations: [...this.relations], suppressed }, sets: new Map(this.sets) };
  }
}

/** 一个方案的总数格子的 id。 */
export interface PlanCellIds {
  R1: string;
  G: string;
  L: string;
  /** 方案后仍不可达的对（全部对 − R1）。 */
  uncovered: string;
  /** 措施 id → 服务的学生（按学生计）。 */
  served: Map<string, string>;
}

/**
 * 把一个方案的总数加进表里（规则见文件头）：R1、G = R1 − R0、L = R0 − R1、仍未覆盖 = 全部对 − R1，
 * 每项选中措施服务的学生；以及它们和 R0、全部对、全部学生的加法关系（补集都是余数）。
 * r0Cell：R0 那一格（障碍汇总的「现在可达」）的 id，它背后的对 = r0Pairs。
 */
export function addPlanCells(
  table: TotalsTable,
  key: string,
  r0Cell: string,
  r0Pairs: ReadonlySet<number>,
  plan: { R1: readonly CoveragePair[]; allocations: readonly Allocation[]; selected_intervention_ids: readonly string[] },
): PlanCellIds {
  const all = table.setOf(BARRIER_ALL_PAIRS_CELL) ?? table.allPairs();
  const r1 = table.pairsOf(plan.R1);
  const g = new Set([...r1].filter((p) => !r0Pairs.has(p)));
  const l = new Set([...r0Pairs].filter((p) => !r1.has(p)));
  const kept = new Set([...r0Pairs].filter((p) => r1.has(p)));
  const u = new Set([...all].filter((p) => !r1.has(p)));
  const ids: PlanCellIds = {
    R1: table.add(`${key}.R1`, 'cell', 'pairs', r1),
    G: table.add(`${key}.G`, 'cell', 'pairs', g),
    L: table.add(`${key}.L`, 'cell', 'pairs', l),
    uncovered: table.add(`${key}.uncovered`, 'cell', 'pairs', u),
    served: new Map(),
  };
  const keptId = table.add(`${key}.kept`, 'hidden', 'pairs', kept);
  table.relate(BARRIER_ALL_PAIRS_CELL, [ids.R1, ids.uncovered]);
  table.relate(ids.R1, [keptId, ids.G]);
  table.relate(r0Cell, [keptId, ids.L]);
  table.relateWithRest(`${key}.G`, BARRIER_ALL_PAIRS_CELL, [ids.G]);
  table.relateWithRest(`${key}.L`, BARRIER_ALL_PAIRS_CELL, [ids.L]);
  for (const m of plan.selected_intervention_ids) {
    const id = table.add(`${key}.served.${m}`, 'cell', 'students', table.studentsOfAllocations(plan.allocations, m));
    table.relateWithRest(`${key}.served.${m}`, ALL_STUDENTS_CELL, [id]);
    ids.served.set(m, id);
  }
  return ids;
}
