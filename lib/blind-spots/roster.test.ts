/**
 * 名单的地区：美国按州（属地国家代码按美国地区）、其他国家只按国家、填不全的不算任何地区；
 * 只列出学生不少于 10 名、且列出它不会让人（连同导入页留空数的档位）把一组学生压到 1–9 人的地区，不带人数。
 */
import { describe, expect, it } from 'vitest';
import { MIN_GROUP_SIZE } from '../joint/small-cells';
import type { OrganizerImportRow } from '../types';
import { regionKey, rosterRegionOf } from './regions';
import { importPageBlankBands, rosterRegionsAtLeast } from './roster';
import { roster, rosterRows } from './testing/fixtures';

const TX = { kind: 'us_state' as const, state: 'TX' };
const regionsOf = (...groups: OrganizerImportRow[][]) => rosterRegionsAtLeast(roster(...groups).rows).regions;
const ZERO = { kind: 'zero' };
const FEWER = { kind: 'fewer_than', limit: 10 };
const range = (low: number) => ({ kind: 'range', low, high: low + 9 });

describe('rosterRegionOf', () => {
  it('美国按州；其他国家只按国家（自由文字的州 / 省不看）；国家或美国的州填不全 → null', () => {
    expect(rosterRegionOf({ country: 'US', state: 'TX' })).toEqual(TX);
    expect(rosterRegionOf({ country: 'CA', state: 'Quebec' })).toEqual({ kind: 'country', country: 'CA' });
    expect(rosterRegionOf({ country: 'GB', state: null })).toEqual({ kind: 'country', country: 'GB' });
    expect(rosterRegionOf({ country: 'US', state: null })).toBeNull();
    expect(rosterRegionOf({ country: 'US', state: 'Texas' })).toBeNull();
    expect(rosterRegionOf({ country: null, state: null })).toBeNull();
    expect(rosterRegionOf({ country: '', state: 'TX' })).toBeNull();
  });

  it('country 是 PR / GU / VI / AS / MP 时按对应的美国地区（与 country = US、state = PR 同一处）；DC 不是国家代码', () => {
    for (const code of ['PR', 'GU', 'VI', 'AS', 'MP']) {
      expect(rosterRegionOf({ country: code, state: 'San Juan' })).toEqual({ kind: 'us_state', state: code });
      expect(rosterRegionOf({ country: code, state: null })).toEqual({ kind: 'us_state', state: code });
      expect(rosterRegionOf({ country: 'US', state: code })).toEqual({ kind: 'us_state', state: code });
    }
    expect(rosterRegionOf({ country: 'US', state: 'DC' })).toEqual({ kind: 'us_state', state: 'DC' });
    expect(rosterRegionOf({ country: 'DC', state: null })).toEqual({ kind: 'country', country: 'DC' });
  });

  it('regionKey', () => {
    expect(regionKey(TX)).toBe('us_state:TX');
    expect(regionKey({ kind: 'country', country: 'CA' })).toBe('country:CA');
  });
});

describe('importPageBlankBands（导入页 country / state 两列留空数的档位）', () => {
  /** country 留空 c 人（state 也留空）、另有 s − c 人只有 state 留空，其余都填了；共 total 人。 */
  const rows = (c: number, s: number, total: number) =>
    roster(rosterRows(c, null, null), rosterRows(s - c, 'US', null), rosterRows(total - s, 'US', 'TX')).rows;

  it('每列 bandCount(留空数)：0、fewer than 10、宽 10 的一档', () => {
    expect(importPageBlankBands(rows(10, 13, 30))).toEqual({ country: range(10), state: range(10) });
    expect(importPageBlankBands(rows(0, 0, 30))).toEqual({ country: ZERO, state: ZERO });
    expect(importPageBlankBands(rows(5, 30, 30))).toEqual({ country: FEWER, state: range(30) });
    expect(importPageBlankBands(rows(0, 25, 30))).toEqual({ country: ZERO, state: range(20) });
  });

  it('留空只看 null（与 blankCountsOfRows 一致）', () => {
    const r = roster(rosterRows(10, '', ''), rosterRows(10, 'US', 'TX')).rows;
    expect(importPageBlankBands(r)).toEqual({ country: ZERO, state: ZERO });
  });
});

describe('rosterRegionsAtLeast：基本', () => {
  it('不到 10 人：数据不足，不列地区，只给总人数', () => {
    expect(rosterRegionsAtLeast(roster(rosterRows(9, 'US', 'CA')).rows)).toEqual({
      status: 'insufficient',
      student_count: 9,
      min_group_size: MIN_GROUP_SIZE,
      regions: [],
    });
    expect(rosterRegionsAtLeast([])).toEqual({ status: 'insufficient', student_count: 0, min_group_size: MIN_GROUP_SIZE, regions: [] });
  });

  it('只列学生不少于 10 名的地区，不带人数；小地区和地点不明的学生不列', () => {
    const r = rosterRegionsAtLeast(
      roster(rosterRows(15, 'US', 'CA'), rosterRows(10, 'US', 'MA'), rosterRows(9, 'US', 'WY'), rosterRows(12, 'US', null), rosterRows(11, null, null)).rows,
    );
    // state 留空 23 → 档位 20–29，列出的都是美国的州 → c = 20；s = 57 − 20 − 20 = 17 → 照列。
    expect(r).toEqual({
      status: 'ok',
      student_count: 57,
      min_group_size: MIN_GROUP_SIZE,
      regions: [
        { kind: 'us_state', state: 'CA' },
        { kind: 'us_state', state: 'MA' },
      ],
    });
  });

  it('不少于 10 人、但没有一个地区达到 10 人：状态 ok，地区为空', () => {
    expect(rosterRegionsAtLeast(roster(rosterRows(5, 'US', 'CA'), rosterRows(5, 'US', 'TX')).rows)).toEqual({
      status: 'ok',
      student_count: 10,
      min_group_size: MIN_GROUP_SIZE,
      regions: [],
    });
  });

  it('非美国学生只按国家：同一国家不同的州 / 省合在一起数，州 / 省的文字不出现在输出里', () => {
    const r = rosterRegionsAtLeast(roster(rosterRows(6, 'CA', 'Quebec'), rosterRows(5, 'CA', 'ON'), rosterRows(20, 'US', 'NY')).rows);
    expect(r.regions).toEqual([
      { kind: 'us_state', state: 'NY' },
      { kind: 'country', country: 'CA' },
    ]);
    expect(JSON.stringify(r)).not.toContain('Quebec');
    expect(JSON.stringify(r)).not.toContain('"ON"');
  });

  it('属地：country = PR 的 6 人与 country = US、state = PR 的 4 人合在一起数（10 人 → 列出）', () => {
    // 另有 AK 5 + WY 5，使名单 20 人、s = 10（只有 PR 10 人时 s = 0，会公开确切人数，不列）。
    expect(regionsOf(rosterRows(6, 'PR', null), rosterRows(4, 'US', 'PR'), rosterRows(5, 'US', 'AK'), rosterRows(5, 'US', 'WY'))).toEqual([{ kind: 'us_state', state: 'PR' }]);
  });

  it('顺序固定（美国各州 → 其他国家），与行的先后、人数无关', () => {
    const a = rosterRegionsAtLeast(roster(rosterRows(10, null, null), rosterRows(20, 'MX', null), rosterRows(10, 'US', 'TX'), rosterRows(30, 'US', 'AL')).rows);
    const b = rosterRegionsAtLeast(roster(rosterRows(30, 'US', 'AL'), rosterRows(10, 'US', 'TX'), rosterRows(20, 'MX', null), rosterRows(10, null, null)).rows);
    expect(a).toEqual(b);
    expect(a.regions).toEqual([{ kind: 'us_state', state: 'AL' }, TX, { kind: 'country', country: 'MX' }]);
  });
});

describe('rosterRegionsAtLeast：卡在门槛上时不列（连同导入页留空数的档位会把一组压到 1 人）', () => {
  it('例 1：11 人 = TX 10 + 1 名国家和州都没填 → c = 0、s = 1，不列 TX', () => {
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(1, null, null))).toEqual([]);
  });

  it('例 2：21 人 = 10 名国家没填 + TX 10 + 1 名（US，没填州）→ country 档 10–19，c = 10、s = 1，不列 TX', () => {
    const rows = roster(rosterRows(10, null, null), rosterRows(10, 'US', 'TX'), rosterRows(1, 'US', null)).rows;
    expect(importPageBlankBands(rows)).toEqual({ country: range(10), state: range(10) });
    expect(rosterRegionsAtLeast(rows).regions).toEqual([]);
  });

  it('例 3：21 人 = TX 10 + 10 名（US，没填州）+ AK 1 → state 档 10–19，c = 10、s = 1，不列 TX', () => {
    const rows = roster(rosterRows(10, 'US', 'TX'), rosterRows(10, 'US', null), rosterRows(1, 'US', 'AK')).rows;
    expect(importPageBlankBands(rows)).toEqual({ country: ZERO, state: range(10) });
    expect(rosterRegionsAtLeast(rows).regions).toEqual([]);
  });

  it('26 人 = TX 10 + 15 名国家没填 + AK 1 → 读者只知道 country 留空在 10–19，c = 10、s = 6，不列 TX', () => {
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(15, null, null), rosterRows(1, 'US', 'AK'))).toEqual([]);
  });

  it('TX 10 + 11 名（US，没填州）→ state 档 10–19，c = 10、s = 1，不列（只知道档位，不知道是 11）', () => {
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(11, 'US', null))).toEqual([]);
  });

  it('对照：TX 15 + 6 名国家没填 → c = 0、s = 11，照列', () => {
    expect(regionsOf(rosterRows(15, 'US', 'TX'), rosterRows(6, null, null))).toEqual([TX]);
  });

  it('TX 10 + 20 名（US，没填州）→ state 档 20–29，c = 20、s = 0：会公开 TX 恰好 10 人，不列', () => {
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(20, 'US', null))).toEqual([]);
  });

  it('n = 20 = TX 10 + CA 10 → c = 0、s = 0：列出两处会公开每处恰好 10 人 → 去掉 TX；只列 CA 时 s = 10，照列', () => {
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(10, 'US', 'CA'))).toEqual([{ kind: 'us_state', state: 'CA' }]);
  });

  it('对照：TX 10 + 30 名（US，没填州）→ state 档 30–39，c = 30、s = 0 → 不列；TX 10 + CA 10 + 10 名国家没填 → c = 10、s = 0，去掉 TX；只列 CA 时 s = 10，照列', () => {
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(30, 'US', null))).toEqual([]);
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(10, 'US', 'CA'), rosterRows(10, null, null))).toEqual([{ kind: 'us_state', state: 'CA' }]);
  });

  it('两个地区：去掉固定顺序里最后一个（TX）之后，剩下的（CA）照列', () => {
    // 21 人 = CA 10 + TX 10 + 1 名国家没填：c = 0，s = 21 − 20 = 1 → 去掉 TX → s = 11。
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(10, 'US', 'CA'), rosterRows(1, null, null))).toEqual([{ kind: 'us_state', state: 'CA' }]);
  });

  it('去掉地区后 c 变了（列出一个国家 + 一个美国州）', () => {
    // TX 10 + GB 11（填了州）：列 TX、GB 时 s = 1 → 去掉 GB；只列 TX 时 state 留空为 0，c = 0、s = 11 → 照列 TX。
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(11, 'GB', 'London'))).toEqual([TX]);
    // TX 10 + GB 11（都没填州）：列 TX、GB 时 state 留空不能用（没填州的可能就在 GB），c = 0、s = 1 → 去掉 GB；
    // 只列 TX 时 state 留空（档 10–19）能用了，c 变成 10、s = 1 → TX 也去掉。
    const rows = roster(rosterRows(10, 'US', 'TX'), rosterRows(11, 'GB', null)).rows;
    expect(importPageBlankBands(rows)).toEqual({ country: ZERO, state: range(10) });
    expect(rosterRegionsAtLeast(rows).regions).toEqual([]);
  });

  it('列出的是属地（PR）时 state 留空数不能当作「在列出地区以外」：country = PR、没填州的学生就在 PR 里', () => {
    // PR 10（country = PR，没填州）+ AK 1：c = 0、s = 1 → 不列。
    expect(regionsOf(rosterRows(10, 'PR', null), rosterRows(1, 'US', 'AK'))).toEqual([]);
    // PR 10（US，PR）+ 10 名（US，没填州）+ AK 1：state 档 10–19，但读者不能确定这些人在 PR 以外
    // （也可能是 country = PR、没填州的），所以 c = 0、s = 11 → 照列。对比例 3：同样的数字换成 TX 就不列。
    const rows = roster(rosterRows(10, 'US', 'PR'), rosterRows(10, 'US', null), rosterRows(1, 'US', 'AK')).rows;
    expect(importPageBlankBands(rows)).toEqual({ country: ZERO, state: range(10) });
    expect(rosterRegionsAtLeast(rows).regions).toEqual([{ kind: 'us_state', state: 'PR' }]);
  });

  it('穷举（n ≤ 25；TX、AK、美国没填州、国家没填的所有人数组合）：读者用档位下界推出的上界 s 不落在 0–9；输出只取决于读者看得到的东西', () => {
    const atLeast = (k: number) => (k >= MIN_GROUP_SIZE ? Math.floor(k / 10) * 10 : 0);
    const bandKey = (k: number) => (k === 0 ? '0' : k < MIN_GROUP_SIZE ? '<10' : `${Math.floor(k / 10) * 10}`);
    const outputByView = new Map<string, string>();
    let checked = 0;
    for (let tx = 0; tx <= 25; tx++) {
      for (let ak = 0; tx + ak <= 25; ak++) {
        for (let usNoState = 0; tx + ak + usNoState <= 25; usNoState++) {
          for (let noCountry = 0; tx + ak + usNoState + noCountry <= 25; noCountry++) {
            const n = tx + ak + usNoState + noCountry;
            if (n < MIN_GROUP_SIZE) continue;
            const rows = roster(rosterRows(tx, 'US', 'TX'), rosterRows(ak, 'US', 'AK'), rosterRows(usNoState, 'US', null), rosterRows(noCountry, null, null)).rows;
            const listed = rosterRegionsAtLeast(rows).regions;
            // 列出的地区都真的不少于 10 人。
            for (const r of listed) expect(r.kind === 'us_state' && (r.state === 'TX' ? tx : ak)).toBeGreaterThanOrEqual(MIN_GROUP_SIZE);
            // 读者看得到的：导入页两列留空数的档位（独立按档位规则算一遍）。列出的只可能是 TX / AK（美国的州、不是属地），
            // 所以两组都一定在列出地区之外，各自至少有档位下界那么多人（zero / fewer than 10 算 0）。
            // 一个地区都不列时本页不给上界（s 不适用；导入页自己的档位不归这里管）。
            const c = Math.max(atLeast(noCountry), atLeast(usNoState + noCountry));
            const s = n - MIN_GROUP_SIZE * listed.length - c;
            if (listed.length > 0) {
              expect(s >= MIN_GROUP_SIZE, `TX ${tx} AK ${ak} US-no-state ${usNoState} no-country ${noCountry} → s = ${s}`).toBe(true);
            }
            // 名单总人数、不少于 10 人的地区、两列留空数的档位都相同 → 输出相同。
            const view = [n, tx >= 10, ak >= 10, bandKey(noCountry), bandKey(usNoState + noCountry)].join('|');
            const out = JSON.stringify(listed);
            const seen = outputByView.get(view);
            if (seen === undefined) outputByView.set(view, out);
            else expect(out, view).toBe(seen);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(20000);
  });

  it('输出只取决于读者本来就看得到的东西：名单总人数、不少于 10 人的地区、导入页两列留空数的档位', () => {
    // 只在小组上不同、但 state 留空的档位不同（fewer than 10 / 10–19）→ 一个列 TX、一个不列。
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(9, 'US', null), rosterRows(2, 'US', 'AK'))).toEqual([TX]);
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(10, 'US', null), rosterRows(1, 'US', 'AK'))).toEqual([]);
    // 档位相同（10–19）→ 输出相同。
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(10, 'US', null), rosterRows(1, 'US', 'WY'))).toEqual([]);
    expect(regionsOf(rosterRows(10, 'US', 'TX'), rosterRows(11, 'US', null))).toEqual([]);
  });
});
