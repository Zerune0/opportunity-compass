/**
 * 小组人数保护（纯函数）——全仓库唯一的一份规则，lib/organizer-import（导入页的留空数）与 lib/joint
 * （导入名单上的障碍汇总与 What-if）共用。产品规则：主办方只看汇总；任何少于最小组规模的组都不显示数字
 * （any group smaller than the minimum group size shows no number）。
 *
 * 一、单个计数：protectCount(count, total)
 *   这一组的人数与补集（total − count）都是 0 或不少于 MIN_GROUP_SIZE 时才显示确切数字，否则不显示
 *   （总数已经显示了，补集是 1–9 时读者一减就知道那一小组有几个人）。
 *
 * 二、整张表：protectTable(cells, relations, options)
 *   每一格给出「它背后的不同学生」（集合；格子里显示的数字可以是（学生, 机会）对数，人数规则只看学生）。
 *   - 格子的角色：'cell' = 可以显示、受保护；'fixed' = 总是显示的整份名单的总数（学生数、对数）；
 *     'hidden' = 从不显示、但可以从别的格子算出来的余数（如「交通可靠的对」= 该形式的对 − 两列）。
 *   - 关系（relation）：total = parts 之和（按对计的加法关系），如一列各行加起来等于总数。
 *   规则（按顺序做到不动点）：
 *   1. 初次抑制：人数是 1 至 MIN_GROUP_SIZE − 1 的 'cell' 不显示。名单总人数不到最小组规模时（options.suppressAll），
 *      全部 'cell' 都不显示（acceptance：8 人的名单没有任何分组格子显示数字，0 也不显示）。
 *      options.forcedSuppressed 里的格子也一开始就不显示（两份报告共用格子时，沿用另一份报告的结论）。
 *   2. 推算闭包：已显示的格子都已知；某条关系里只剩一个未知成员时它可以被算出来，也算已知（反复做）。
 *   3. 违规 (a)：不显示的格子被算出来了，或人数是 1–9 的 'hidden' 余数被算出来了 → 在算出它的那条关系里
 *      再抑制一格（互补抑制）。按推算的先后处理，最早被算出来的先处理（推算链的源头）。
 *   4. 违规 (b)：一条关系的 total 已知时，其余不显示的 parts 的合计也能算出来；这些格子背后的学生（并集）
 *      是 1–9 人 → 在这条关系的 parts 里再抑制一格（parts 都不能再抑制时抑制 total）。
 *      这一条同时覆盖了 protectCount 的「补集」规则：显示一格后其余各格合计是一个小组，同样不行。
 *   5. 选哪一格再抑制：只选还在显示的 'cell'；先选人数不为 0 的（抑制 0 格起不到掩护作用），其中人数最少的，
 *      人数相同按关系里的成员顺序（确定性）。关系里没有可选的格子时，沿着「算出其他成员的关系」往回找；
 *      都找不到（只剩 'fixed' 的总数）时这条关系不再处理——只可能发生在整份名单本身就不到最小组规模时，
 *      而整份名单的人数按规定照常显示。
 *   比率（百分比）只有分子、分母都显示时才显示（由调用方按结果判断）。
 *   局限（启发式，写明）：每条关系单独判断「至少两格一起不显示、且合计不是小组」，这是常用的互补抑制做法，
 *   不保证挡住所有跨多条关系的线性推算（如解联立方程得到区间）；相互重叠的分组（如两条公平底线的群体有交集）
 *   之间的差集不在这里处理。'hidden' 余数可以出现在多条关系里：推算闭包把能算出来的余数当作已知，再用到别的关系里。
 *
 * 纯函数、确定性：不读时钟、无随机、无 IO。
 */

/** 最小组规模：少于这么多名学生的组不显示数字。 */
export const MIN_GROUP_SIZE = 10;

export type ProtectedCount = { kind: 'exact'; count: number } | { kind: 'suppressed' };

/**
 * 按（学生, 机会）对计数的受保护格子：显示时只给对数（count），不显示时没有任何数字。
 * 显示与否按背后的**不同学生数**判断，但学生数**不输出**：同一批对的对数与学生数不能同时让主办方看到，
 * 否则两数相减就露出小群体（例：两个机会，18 个对 / 15 名学生 → 恰好 3 人在两个机会上都不合格）。
 */
export type ProtectedPairCount = ProtectedCount;

/** 一个组的人数能不能单独显示：0 或不少于最小组规模。 */
export function isShowableGroupSize(n: number, minGroupSize: number = MIN_GROUP_SIZE): boolean {
  return n === 0 || n >= minGroupSize;
}

/**
 * 一个计数能不能原样显示。count = 这一组的人数，total = 全部人数（count 所在的整体）。
 * 输入不合理（不是非负整数、count > total）时一律不显示（宁可少显示）。
 */
export function protectCount(count: number, total: number, minGroupSize: number = MIN_GROUP_SIZE): ProtectedCount {
  const valid = Number.isInteger(count) && Number.isInteger(total) && count >= 0 && count <= total;
  if (!valid) return { kind: 'suppressed' };
  return isShowableGroupSize(count, minGroupSize) && isShowableGroupSize(total - count, minGroupSize)
    ? { kind: 'exact', count }
    : { kind: 'suppressed' };
}

// ───────────────────────────── 整张表 ─────────────────────────────

/** 'cell' = 可显示、受保护；'fixed' = 总是显示的总数；'hidden' = 从不显示的余数。 */
export type ProtectionRole = 'cell' | 'fixed' | 'hidden';

export interface ProtectionCell {
  id: string;
  role: ProtectionRole;
  /** 这一格背后的不同学生（任意可比较的键，如学生在名单里的下标）。 */
  students: ReadonlySet<number>;
}

/** total = parts 之和（按格子里显示的数字计）。 */
export interface ProtectionRelation {
  total: string;
  parts: readonly string[];
}

export interface ProtectTableOptions {
  minGroupSize?: number;
  /** true = 全部 'cell' 都不显示（整份名单不到最小组规模时用）。 */
  suppressAll?: boolean;
  /**
   * 一开始就不显示的 'cell'（如另一份报告里已经不显示的同一格）：不论人数都不显示，也照样受互补抑制保护。
   * 另一份报告里已经显示的格子请用 'fixed'。
   */
  forcedSuppressed?: ReadonlySet<string>;
}

/**
 * 返回不显示的 'cell' 的 id（规则见文件头第二部分）。关系里引用了不存在的格子时抛错（调用方的程序错误）。
 */
export function protectTable(
  cells: readonly ProtectionCell[],
  relations: readonly ProtectionRelation[],
  options: ProtectTableOptions = {},
): Set<string> {
  const min = options.minGroupSize ?? MIN_GROUP_SIZE;
  const byId = new Map<string, ProtectionCell>();
  for (const c of cells) {
    if (byId.has(c.id)) throw new Error(`protectTable: duplicate cell id "${c.id}"`);
    byId.set(c.id, c);
  }
  const members = relations.map((r) => [r.total, ...r.parts]);
  for (const m of members) for (const id of m) if (!byId.has(id)) throw new Error(`protectTable: unknown cell id "${id}"`);

  const small = (c: ProtectionCell) => !isShowableGroupSize(c.students.size, min);
  const suppressed = new Set<string>();
  for (const c of cells) {
    if (c.role === 'cell' && (options.suppressAll === true || small(c) || options.forcedSuppressed?.has(c.id) === true)) suppressed.add(c.id);
  }
  const displayed = (id: string) => {
    const c = byId.get(id)!;
    return c.role === 'fixed' || (c.role === 'cell' && !suppressed.has(id));
  };
  const unfixable = new Set<number>();

  // 每一轮：推算闭包 → 找第一处违规 → 再抑制一格（或标记无法处理）。每轮要么多抑制一格、要么多标记一条关系，必然结束。
  for (;;) {
    const known = new Set<string>(cells.filter((c) => displayed(c.id)).map((c) => c.id));
    const derivedBy = new Map<string, number>();
    /** 按推算的先后顺序：越早算出来的，用到的越是直接显示的格子。 */
    const derivedOrder: string[] = [];
    for (let changed = true; changed; ) {
      changed = false;
      members.forEach((m, ri) => {
        const unknown = m.filter((id) => !known.has(id));
        if (unknown.length === 1) {
          known.add(unknown[0]);
          derivedBy.set(unknown[0], ri);
          derivedOrder.push(unknown[0]);
          changed = true;
        }
      });
    }

    let target: { relation: number; preferParts: boolean } | null = null;
    // (a) 不显示的格子（或小组余数）被算出来了。从最早的推算处下手（在链条的源头加一格，后面的推算一起断掉）。
    for (const id of derivedOrder) {
      const c = byId.get(id)!;
      const ri = derivedBy.get(id)!;
      if (unfixable.has(ri)) continue;
      if (suppressed.has(c.id) || (c.role === 'hidden' && small(c))) {
        target = { relation: ri, preferParts: false };
        break;
      }
    }
    // (b) 已知总数减去显示的部分 = 一个小组。
    if (target === null) {
      for (let ri = 0; ri < relations.length && target === null; ri++) {
        if (unfixable.has(ri)) continue;
        const r = relations[ri];
        if (!known.has(r.total)) continue;
        const hiddenParts = r.parts.filter((p) => !known.has(p));
        if (hiddenParts.length === 0) continue;
        const union = new Set<number>();
        for (const p of hiddenParts) for (const s of byId.get(p)!.students) union.add(s);
        if (!isShowableGroupSize(union.size, min)) target = { relation: ri, preferParts: true };
      }
    }
    if (target === null) break;

    const pick = chooseCandidate(target.relation, target.preferParts);
    if (pick === null) unfixable.add(target.relation);
    else suppressed.add(pick);

    function chooseCandidate(start: number, preferParts: boolean): string | null {
      // 先在这条关系里找；找不到时沿「算出其他成员的关系」往回找（广度优先，确定性）。
      const seen = new Set<number>([start]);
      const queue = [start];
      while (queue.length > 0) {
        const ri = queue.shift()!;
        const r = relations[ri];
        const ordered = preferParts && ri === start ? [...r.parts, r.total] : members[ri];
        const candidates = ordered.filter((id) => byId.get(id)!.role === 'cell' && !suppressed.has(id));
        if (candidates.length > 0) {
          const nonZero = candidates.filter((id) => byId.get(id)!.students.size > 0);
          const pool = nonZero.length > 0 ? nonZero : candidates;
          let best = pool[0];
          for (const id of pool) if (byId.get(id)!.students.size < byId.get(best)!.students.size) best = id;
          return best;
        }
        for (const id of members[ri]) {
          const from = derivedBy.get(id);
          if (from !== undefined && !seen.has(from)) {
            seen.add(from);
            queue.push(from);
          }
        }
      }
      return null;
    }
  }
  return suppressed;
}

/** 由显示与否得到格子的结果：不显示 → suppressed；显示 → exact（count 为调用方给的显示数字）。 */
export function cellResult(suppressed: ReadonlySet<string>, id: string, count: number): ProtectedCount {
  return suppressed.has(id) ? { kind: 'suppressed' } : { kind: 'exact', count };
}

/** 0..n−1 的集合（用于只有人数、且各组层层包含的表，如公平底线：全部 ⊇ 群体 ⊇ 可覆盖 ⊇ 已覆盖）。 */
export function rangeSet(n: number): Set<number> {
  const out = new Set<number>();
  for (let k = 0; k < n; k++) out.add(k);
  return out;
}
