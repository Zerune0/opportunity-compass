/**
 * 导入名单的 What-if 在求解器达到搜索上限时的后备方案（C2 评审「求解器断崖」）。
 *
 * 问题：求解器先为每个（学生, 机会）对枚举措施子集（每个子集计 1 个节点）。2,000 名学生 × 13 个以上机会 × 3 项措施时，
 * 这一步就用完了 200,000 个节点，搜索还没开始，返回的是空方案（G = 0），哪怕预算够帮很多人。
 *
 * 做法（只在导入名单的调用处用，示例场景永远不走这里，输出不变）：
 * 1. greedyImportedPlan：一个简单、确定性的贪心方案。
 *    - 每个现在不可达的对：先看「全部适用的措施」能不能让它可达，不能就跳过；能的话按单价从高到低逐个试着去掉措施，
 *      去掉后仍可达就去掉——得到一个最小的措施集合（每个对最多 1 + 措施数 次可达性判断）。
 *    - 按「这个对现在还要花的钱」从少到多（同价按学生 id、机会 id）逐个加入：同一（措施, 学生）只付一次单价，
 *      措施第一次用上时付固定成本；超预算或超名额（不同学生数）就跳过。加完一轮后，被跳过的对按新的花费再试，
 *      直到某一轮什么也没加入（最多 MAX_PASSES 轮）。
 *    - 只处理导入名单的形状：保护模式、没有已有支持、措施没有前置依赖或互斥、名额按整份名单算。别的情形返回 null。
 * 2. solveImported：先照常 solveJoint；只有状态是 SEARCH_LIMIT_REACHED 时才算贪心方案，用 ./verify 独立复核，
 *    复核通过且净值 N 比求解器的方案大，才换成贪心方案（状态仍是 SEARCH_LIMIT_REACHED：没有证明最优）。
 *    返回 fallback 说明有没有换（页面据此写「搜索提前停止，这是找到的最好方案，没有证明最优」）。
 *
 * 纯函数、确定性：不读时钟、无随机、无 IO、不修改输入。
 */
import type { Allocation, Intervention, JointPlan, JointResult, Scenario, SolveOptions, VerifyOptions } from '../types';
import { solveJoint } from './solve';
import { createJointEvaluator, verifyAndMeasure } from './verify';

/** 被跳过的对最多再试几轮。 */
const MAX_PASSES = 6;
const EPS = 1e-9;

const cmpStr = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

interface Candidate {
  s: string;
  o: string;
  /** 让这个对可达的最小措施集合（id 升序）。 */
  set: string[];
}

/** 导入名单形状的场景上的贪心方案；场景或选项不是这个形状时返回 null（规则见文件头）。 */
export function greedyImportedPlan(scenario: Scenario, options: SolveOptions = {}): JointPlan | null {
  if (options.mode === 'tradeoff') return null;
  if ((scenario.existing_grants ?? []).length > 0) return null;
  const approved = scenario.interventions.filter((iv) => iv.status !== 'pending').sort((a, b) => cmpStr(a.id, b.id));
  const shapeOk = (iv: Intervention) =>
    (iv.requires ?? []).length === 0 &&
    (iv.mutually_exclusive_with ?? []).length === 0 &&
    (iv.capacity == null || iv.capacity_scope === undefined || iv.capacity_scope === 'total');
  if (!approved.every(shapeOk)) return null;
  if (approved.length === 0) return { selected_intervention_ids: [], allocations: [], revoked_grant_ids: [] };

  const evaluator = createJointEvaluator(scenario);
  const byId = new Map(approved.map((iv) => [iv.id, iv]));
  const unit = (id: string) => byId.get(id)?.unit_cost_usd ?? 0;
  const fixed = (id: string) => byId.get(id)?.fixed_cost_usd ?? 0;
  const reachable = (s: string, o: string, ids: readonly string[]) => evaluator.evaluate(s, o, ids)?.reachable === true;

  const students = [...scenario.students].map((x) => x.id).sort(cmpStr);
  const opps = [...scenario.opportunities].map((x) => x.id).sort(cmpStr);
  const candidates: Candidate[] = [];
  for (const s of students) {
    for (const o of opps) {
      if (reachable(s, o, [])) continue;
      const applicable = approved.filter((iv) => iv.opportunity_ids == null || iv.opportunity_ids.includes(o)).map((iv) => iv.id);
      if (applicable.length === 0 || !reachable(s, o, applicable)) continue;
      // 按单价从高到低试着去掉（同价按 id 降序，确定性）。
      let set = [...applicable];
      const order = [...applicable].sort((a, b) => unit(b) - unit(a) || cmpStr(b, a));
      for (const id of order) {
        const without = set.filter((x) => x !== id);
        if (without.length > 0 && reachable(s, o, without)) set = without;
      }
      candidates.push({ s, o, set: set.sort(cmpStr) });
    }
  }

  const budget = Number.isFinite(scenario.budget_usd) ? scenario.budget_usd : 0;
  let spent = 0;
  const selected = new Set<string>();
  /** 措施 → 已经分到它的学生。 */
  const served = new Map<string, Set<string>>();
  const accepted: Candidate[] = [];
  const costNow = (c: Candidate) => {
    let x = 0;
    for (const id of c.set) {
      if (!selected.has(id)) x += fixed(id);
      if (!(served.get(id)?.has(c.s) ?? false)) x += unit(id);
    }
    return x;
  };
  const fits = (c: Candidate) =>
    c.set.every((id) => {
      const cap = byId.get(id)?.capacity;
      const set = served.get(id);
      return cap == null || (set?.has(c.s) ?? false) || (set?.size ?? 0) + 1 <= cap;
    });

  let pending = candidates;
  for (let pass = 0; pass < MAX_PASSES && pending.length > 0; pass++) {
    const ordered = pending
      .map((c) => ({ c, cost: costNow(c) }))
      .sort((a, b) => a.cost - b.cost || cmpStr(a.c.s, b.c.s) || cmpStr(a.c.o, b.c.o));
    const skipped: Candidate[] = [];
    for (const { c } of ordered) {
      const cost = costNow(c);
      if (spent + cost <= budget + EPS && fits(c)) {
        spent += cost;
        for (const id of c.set) {
          selected.add(id);
          const set = served.get(id) ?? new Set<string>();
          set.add(c.s);
          served.set(id, set);
        }
        accepted.push(c);
      } else {
        skipped.push(c);
      }
    }
    if (skipped.length === pending.length) break;
    pending = skipped;
  }

  // 分配：按 (措施, 学生, 机会) 升序；同一（措施, 学生）只有第一条记单价（契约第 3 条第 6 款）。
  const allocations: Allocation[] = accepted
    .flatMap((c) => c.set.map((id) => ({ intervention_id: id, student_id: c.s, opportunity_id: c.o, cost_usd: 0 })))
    .sort((a, b) => cmpStr(a.intervention_id, b.intervention_id) || cmpStr(a.student_id, b.student_id) || cmpStr(a.opportunity_id, b.opportunity_id));
  const paid = new Set<string>();
  for (const a of allocations) {
    const key = JSON.stringify([a.intervention_id, a.student_id]);
    if (paid.has(key)) continue;
    paid.add(key);
    a.cost_usd = unit(a.intervention_id);
  }
  return { selected_intervention_ids: [...selected].sort(cmpStr), allocations, revoked_grant_ids: [] };
}

/**
 * 换成贪心方案时代替求解器「Search limit reached …」那句的说明（那句说的是「没有启用任何措施的占位方案」，与显示的方案不符）。
 * 不含数字。
 */
export const GREEDY_FALLBACK_NOTE =
  'Search limit reached; optimality is not proven. The plan shown comes from a simple rule (cheapest pairs first, within budget and places). It passed independent verification and reaches more pairs than the search found before it stopped. A better plan may exist.';

/** solveImported 的结果：fallback = 'greedy' 时主方案换成了复核通过、更好的贪心方案。 */
export interface ImportedSolveOutcome {
  result: JointResult;
  fallback: 'none' | 'greedy';
}

function verifyOptionsOf(opts: SolveOptions): VerifyOptions {
  const vo: VerifyOptions = {};
  if (opts.mode !== undefined) vo.mode = opts.mode;
  if (opts.loss_cap !== undefined) vo.loss_cap = opts.loss_cap;
  if (opts.required_intervention_ids !== undefined) vo.required_intervention_ids = opts.required_intervention_ids;
  if (opts.min_gain !== undefined) vo.min_gain = opts.min_gain;
  if (opts.fairness_floors !== undefined) vo.fairness_floors = opts.fairness_floors;
  return vo;
}

/** 求解；达到搜索上限时，复核通过且更好的贪心方案代替求解器的方案（规则见文件头）。 */
export function solveImported(scenario: Scenario, options: SolveOptions = {}): ImportedSolveOutcome {
  const r = solveJoint(scenario, options);
  if (r.status !== 'SEARCH_LIMIT_REACHED') return { result: r, fallback: 'none' };
  const plan = greedyImportedPlan(scenario, options);
  if (plan === null || plan.allocations.length === 0) return { result: r, fallback: 'none' };
  const { result: v, metrics } = verifyAndMeasure(createJointEvaluator(scenario), plan, verifyOptionsOf(options));
  if (!v.passed || metrics.N <= r.N) return { result: r, fallback: 'none' };
  const result: JointResult = {
    ...r,
    selected_intervention_ids: plan.selected_intervention_ids,
    allocations: plan.allocations,
    revoked_grant_ids: [],
    R1: metrics.R1,
    G: metrics.G,
    L: metrics.L,
    N: metrics.N,
    cost: { fixed_usd: metrics.fixed_usd, marginal_usd: metrics.marginal_usd, total_usd: metrics.total_usd },
    lost_pairs: metrics.lost_pairs,
    revocations: metrics.revocations,
    verification: v,
    // 求解器那句「Search limit reached … placeholder plan with no measures enabled」说的是它自己的空方案，换掉。
    notes: [...r.notes.filter((n) => !n.startsWith('Search limit reached')), GREEDY_FALLBACK_NOTE],
  };
  if (metrics.fairness !== null) result.fairness = metrics.fairness;
  else delete result.fairness;
  return { result, fallback: 'greedy' };
}
