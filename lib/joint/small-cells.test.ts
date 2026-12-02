/**
 * 小组人数保护：protectCount（单个计数）与 protectTable（整张表的初次抑制 + 互补抑制）。
 */
import { describe, expect, it } from 'vitest';
import {
  MIN_GROUP_SIZE,
  cellResult,
  isShowableGroupSize,
  protectCount,
  protectTable,
  rangeSet,
  type ProtectionCell,
  type ProtectionRelation,
} from './small-cells';
import * as fromImport from '../organizer-import/protect';

/** start 起的 n 个学生（不同格子用不重叠的区间 = 不同的学生）。 */
const people = (start: number, n: number): Set<number> => new Set(Array.from({ length: n }, (_, k) => start + k));
const cell = (id: string, students: Set<number>, role: ProtectionCell['role'] = 'cell'): ProtectionCell => ({ id, role, students });

describe('protectCount / isShowableGroupSize', () => {
  it('导入页仍从 lib/organizer-import/protect 拿到同一份实现', () => {
    expect(fromImport.protectCount).toBe(protectCount);
    expect(fromImport.MIN_GROUP_SIZE).toBe(MIN_GROUP_SIZE);
  });

  it('0 或不少于 10 才能单独显示', () => {
    expect([0, 1, 9, 10, 57].map((n) => isShowableGroupSize(n))).toEqual([true, false, false, true, true]);
  });

  it('protectTable 在「总数 = 这一格 + 其余」的两格表上与 protectCount 结论相同（0–30 全部组合）', () => {
    for (let total = 0; total <= 30; total++) {
      for (let count = 0; count <= total; count++) {
        const cells = [cell('total', people(0, total), 'fixed'), cell('x', people(0, count)), cell('rest', people(count, total - count), 'hidden')];
        const suppressed = protectTable(cells, [{ total: 'total', parts: ['x', 'rest'] }]);
        expect(cellResult(suppressed, 'x', count), `${count}/${total}`).toEqual(protectCount(count, total));
      }
    }
  });
});

describe('protectTable：初次抑制', () => {
  it('人数 1–9 的格子不显示；0 与不少于 10 的显示', () => {
    const cells = [cell('N', people(0, 60), 'fixed'), cell('a', people(0, 30)), cell('b', people(30, 30)), cell('z', new Set())];
    const s = protectTable(cells, [{ total: 'N', parts: ['a', 'b', 'z'] }]);
    expect([...s]).toEqual([]);
  });

  it('按人数判断，不按格子里显示的对数：12 个对只来自 6 名学生 → 不显示', () => {
    const cells = [cell('N', people(0, 50), 'fixed'), cell('pairs12', people(0, 6)), cell('rest', people(6, 44), 'hidden')];
    expect(protectTable(cells, [{ total: 'N', parts: ['pairs12', 'rest'] }]).has('pairs12')).toBe(true);
  });

  it('suppressAll：全部格子都不显示（包括 0），固定的总数照常', () => {
    const cells = [cell('N', people(0, 8), 'fixed'), cell('a', people(0, 8)), cell('z', new Set())];
    const s = protectTable(cells, [{ total: 'N', parts: ['a', 'z'] }], { suppressAll: true });
    expect([...s].sort()).toEqual(['a', 'z']);
  });
});

describe('protectTable：互补抑制', () => {
  it('一列三行加起来是已知总数：只有一格小时再抑制一格（人数最少的非 0 格），使它算不出来', () => {
    const cells = [cell('N', people(0, 50), 'fixed'), cell('a', people(0, 30)), cell('b', people(30, 15)), cell('c', people(45, 5))];
    const s = protectTable(cells, [{ total: 'N', parts: ['a', 'b', 'c'] }]);
    expect([...s].sort()).toEqual(['b', 'c']);
  });

  it('不显示的几格合计仍是小组（45 / 3 / 2）→ 全部不显示（等同 protectCount 的补集规则）', () => {
    const cells = [cell('N', people(0, 50), 'fixed'), cell('a', people(0, 45)), cell('b', people(45, 3)), cell('c', people(48, 2))];
    const s = protectTable(cells, [{ total: 'N', parts: ['a', 'b', 'c'] }]);
    expect([...s].sort()).toEqual(['a', 'b', 'c']);
  });

  it('0 格不拿来作掩护（抑制 0 起不到作用），改选人数最少的非 0 格', () => {
    const cells = [cell('N', people(0, 50), 'fixed'), cell('a', people(0, 25)), cell('b', people(25, 20)), cell('c', people(45, 5)), cell('z', new Set())];
    const s = protectTable(cells, [{ total: 'N', parts: ['a', 'b', 'c', 'z'] }]);
    expect([...s].sort()).toEqual(['b', 'c']);
  });

  it('不显示的余数（hidden）是小组时，不能让它被算出来', () => {
    // 线下形式 40 对 = 交通受限 20 + 没填交通 15 + 交通可靠（不显示）5
    const cells = [
      cell('N', people(0, 100), 'fixed'),
      cell('total', people(0, 40)),
      cell('limited', people(0, 20)),
      cell('not_recorded', people(20, 15)),
      cell('reliable', people(35, 5), 'hidden'),
      cell('rest', people(40, 60), 'hidden'),
    ];
    const s = protectTable(cells, [
      { total: 'N', parts: ['total', 'rest'] },
      { total: 'total', parts: ['limited', 'not_recorded', 'reliable'] },
    ]);
    expect([...s]).toEqual(['not_recorded']);
  });

  it('不显示的余数不是小组时可以被算出来（不多抑制）', () => {
    const cells = [cell('N', people(0, 60), 'fixed'), cell('x', people(0, 30)), cell('rest', people(30, 30), 'hidden')];
    expect([...protectTable(cells, [{ total: 'N', parts: ['x', 'rest'] }])]).toEqual([]);
  });

  it('二维表（行、列、总计都显示）：一格小 → 抑制成一个矩形，每行每列都至少两格不显示', () => {
    // a b | r1      20  5 | 25
    // c d | r2      30 25 | 55
    // c1 c2 | G     50 30 | 80
    const cells = [
      cell('G', people(0, 80), 'fixed'),
      cell('a', people(0, 20)),
      cell('b', people(20, 5)),
      cell('c', people(25, 30)),
      cell('d', people(55, 25)),
      cell('r1', people(0, 25)),
      cell('r2', people(25, 55)),
      cell('c1', new Set([...people(0, 20), ...people(25, 30)])),
      cell('c2', new Set([...people(20, 5), ...people(55, 25)])),
    ];
    const relations: ProtectionRelation[] = [
      { total: 'r1', parts: ['a', 'b'] },
      { total: 'r2', parts: ['c', 'd'] },
      { total: 'c1', parts: ['a', 'c'] },
      { total: 'c2', parts: ['b', 'd'] },
      { total: 'G', parts: ['r1', 'r2'] },
      { total: 'G', parts: ['c1', 'c2'] },
    ];
    const s = protectTable(cells, relations);
    expect([...s].sort()).toEqual(['a', 'b', 'c', 'd']);
    // 每条关系里不显示的成员都不止一个（没有哪一格能一减就得出）。
    for (const r of relations) {
      const hidden = [r.total, ...r.parts].filter((id) => s.has(id));
      expect(hidden.length === 0 || hidden.length >= 2, JSON.stringify(r)).toBe(true);
    }
  });

  it('余数出现在两条关系里：从一条算出来的余数会用来推算另一条，所以那一条也要互补抑制', () => {
    // 资格 eligible 的对 40 = 有未化解障碍 20 + 没有（余数 H）20；H = 现在可达 15 + 缺信息（余数）5。
    const cells = [
      cell('N', people(0, 50), 'fixed'),
      cell('eligible', people(0, 40)),
      cell('with_barrier', people(0, 20)),
      cell('H', people(20, 20), 'hidden'),
      cell('reachable', people(20, 15)),
      cell('missing', people(35, 5), 'hidden'),
      cell('rest', people(40, 10), 'hidden'),
    ];
    const s = protectTable(cells, [
      { total: 'N', parts: ['eligible', 'rest'] },
      { total: 'eligible', parts: ['with_barrier', 'H'] },
      { total: 'H', parts: ['reachable', 'missing'] },
    ]);
    expect([...s]).toEqual(['reachable']);
  });

  it('只剩固定总数可以掩护时（整份名单本身就是小组）不会死循环，所有格子都不显示', () => {
    const cells = [cell('N', people(0, 7), 'fixed'), cell('a', people(0, 4)), cell('b', people(4, 3))];
    const s = protectTable(cells, [{ total: 'N', parts: ['a', 'b'] }]);
    expect([...s].sort()).toEqual(['a', 'b']);
  });

  it('确定性：同样的输入两次结果相同', () => {
    const cells = [cell('N', people(0, 50), 'fixed'), cell('a', people(0, 20)), cell('b', people(20, 20)), cell('c', people(40, 5)), cell('d', people(45, 5))];
    const rel = [{ total: 'N', parts: ['a', 'b', 'c', 'd'] }];
    expect([...protectTable(cells, rel)]).toEqual([...protectTable(cells, rel)]);
  });

  it('引用不存在的格子、或格子 id 重复时抛错', () => {
    expect(() => protectTable([cell('N', people(0, 10), 'fixed')], [{ total: 'N', parts: ['nope'] }])).toThrow(/unknown cell/);
    expect(() => protectTable([cell('a', new Set()), cell('a', new Set())], [])).toThrow(/duplicate/);
  });

  it('rangeSet：0..n−1', () => {
    expect([...rangeSet(3)]).toEqual([0, 1, 2]);
    expect(rangeSet(0).size).toBe(0);
  });
});
