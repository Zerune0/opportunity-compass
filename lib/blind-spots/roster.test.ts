/**
 * 名单的地区分布：美国按州、其他国家只按国家、填不全的归 unknown；人数走 protectTable（含互补抑制）。
 */
import { describe, expect, it } from 'vitest';
import { MIN_GROUP_SIZE } from '../joint/small-cells';
import { protectRosterRegions } from './roster';
import { rosterRegionOf } from './regions';
import { roster, rosterRows } from './testing/fixtures';

describe('rosterRegionOf', () => {
  it('美国按州；其他国家只按国家（自由文字的州 / 省不看）；国家或美国的州填不全 → unknown', () => {
    expect(rosterRegionOf({ country: 'US', state: 'TX' })).toEqual({ kind: 'us_state', state: 'TX' });
    expect(rosterRegionOf({ country: 'CA', state: 'Quebec' })).toEqual({ kind: 'country', country: 'CA' });
    expect(rosterRegionOf({ country: 'GB', state: null })).toEqual({ kind: 'country', country: 'GB' });
    expect(rosterRegionOf({ country: 'US', state: null })).toEqual({ kind: 'unknown' });
    expect(rosterRegionOf({ country: 'US', state: 'Texas' })).toEqual({ kind: 'unknown' });
    expect(rosterRegionOf({ country: null, state: null })).toEqual({ kind: 'unknown' });
    expect(rosterRegionOf({ country: '', state: 'TX' })).toEqual({ kind: 'unknown' });
  });
});

describe('protectRosterRegions', () => {
  it('不到 10 人：数据不足，不分地区，只给总人数', () => {
    expect(protectRosterRegions(roster(rosterRows(9, 'US', 'CA')).rows)).toEqual({
      status: 'insufficient',
      student_count: 9,
      min_group_size: MIN_GROUP_SIZE,
      groups: [],
    });
    expect(protectRosterRegions([])).toMatchObject({ status: 'insufficient', student_count: 0, groups: [] });
  });

  it('全部在一个地区、不少于 10 人：照常显示', () => {
    const r = protectRosterRegions(roster(rosterRows(12, 'US', 'CA')).rows);
    expect(r.status).toBe('ok');
    expect(r.groups).toEqual([{ region: { kind: 'us_state', state: 'CA' }, students: { kind: 'exact', count: 12 } }]);
  });

  it('非美国学生只按国家分组：同一国家不同的州 / 省合成一组，州 / 省的文字不出现在输出里', () => {
    const r = protectRosterRegions(roster(rosterRows(6, 'CA', 'Quebec'), rosterRows(5, 'CA', 'ON'), rosterRows(10, 'US', 'NY')).rows);
    expect(r.groups).toEqual([
      { region: { kind: 'us_state', state: 'NY' }, students: { kind: 'exact', count: 10 } },
      { region: { kind: 'country', country: 'CA' }, students: { kind: 'exact', count: 11 } },
    ]);
    expect(JSON.stringify(r)).not.toContain('Quebec');
    expect(JSON.stringify(r)).not.toContain('ON');
  });

  it('小地区不显示，再互补抑制：从输出算不出小地区的人数', () => {
    // CA 15、MA 12、WY 3、加拿大 11、地区不明 2，共 43 人。
    const rows = roster(
      rosterRows(15, 'US', 'CA'),
      rosterRows(12, 'US', 'MA'),
      rosterRows(3, 'US', 'WY'),
      rosterRows(11, 'CA', 'ON'),
      rosterRows(1, 'US', null),
      rosterRows(1, null, null),
    ).rows;
    const r = protectRosterRegions(rows);
    expect(r.student_count).toBe(43);
    expect(r.groups).toEqual([
      { region: { kind: 'us_state', state: 'CA' }, students: { kind: 'exact', count: 15 } },
      { region: { kind: 'us_state', state: 'MA' }, students: { kind: 'exact', count: 12 } },
      { region: { kind: 'us_state', state: 'WY' }, students: { kind: 'suppressed' } },
      // 11 人，但 WY 与「地区不明」合计只有 5 人，所以它也不显示（互补抑制）。
      { region: { kind: 'country', country: 'CA' }, students: { kind: 'suppressed' } },
      { region: { kind: 'unknown' }, students: { kind: 'suppressed' } },
    ]);
    const shown = r.groups.reduce((s, g) => s + (g.students.kind === 'exact' ? g.students.count : 0), 0);
    expect(r.student_count - shown).toBeGreaterThanOrEqual(MIN_GROUP_SIZE);
    expect(r.groups.filter((g) => g.students.kind === 'suppressed').length).toBeGreaterThanOrEqual(2);
  });

  it('两个地区、一个小：两个都不显示（否则总数一减就知道小地区的人数）', () => {
    const r = protectRosterRegions(roster(rosterRows(15, 'US', 'CA'), rosterRows(3, 'US', 'WY')).rows);
    expect(r.groups.map((g) => g.students)).toEqual([{ kind: 'suppressed' }, { kind: 'suppressed' }]);
  });

  it('顺序固定（美国各州 → 其他国家 → unknown），与行的先后、人数无关', () => {
    const a = protectRosterRegions(roster(rosterRows(10, null, null), rosterRows(20, 'MX', null), rosterRows(10, 'US', 'TX'), rosterRows(30, 'US', 'AL')).rows);
    const b = protectRosterRegions(roster(rosterRows(30, 'US', 'AL'), rosterRows(10, 'US', 'TX'), rosterRows(20, 'MX', null), rosterRows(10, null, null)).rows);
    expect(a.groups).toEqual(b.groups);
    expect(a.groups.map((g) => g.region)).toEqual([
      { kind: 'us_state', state: 'AL' },
      { kind: 'us_state', state: 'TX' },
      { kind: 'country', country: 'MX' },
      { kind: 'unknown' },
    ]);
  });
});
