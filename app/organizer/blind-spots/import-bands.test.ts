/**
 * lib/blind-spots 的 importPageBlankBands 是「导入页对 country / state 两列留空数显示什么」的照写（lib 不能 import app/）。
 * 盲点报告靠它判断：列出一个地方会不会让读者连同导入页的档位算出一个很小的学生数。
 * 导入页的显示规则以后一改，这里就要报错，提醒同步改 lib/blind-spots/roster.ts 的规则。
 */
import { describe, expect, it } from 'vitest';
import { importPageBlankBands } from '@/lib/blind-spots';
import type { OrganizerImportRow } from '@/lib/types';
import { savedListView } from '../import/present';

function row(i: number, country: string | null, state: string | null): OrganizerImportRow {
  return {
    row: i + 2,
    grade: 10,
    age_band: null,
    country,
    state,
    hours_per_week_available: null,
    budget_usd: null,
    transport_level: null,
    devices: null,
    statuses: null,
  };
}

/** groups：[人数, country, state]。 */
function roster(groups: readonly (readonly [number, string | null, string | null])[]): OrganizerImportRow[] {
  const rows: OrganizerImportRow[] = [];
  for (const [count, country, state] of groups) for (let k = 0; k < count; k++) rows.push(row(rows.length, country, state));
  return rows;
}

const ROSTERS: Record<string, OrganizerImportRow[]> = {
  '审查例 1：TX 10 + 国家州都没填 1': roster([[10, 'US', 'TX'], [1, null, null]]),
  '审查例 2：国家没填 10 + TX 10 + 美国没填州 1': roster([[10, null, null], [10, 'US', 'TX'], [1, 'US', null]]),
  '审查例 3：TX 10 + 美国没填州 10 + AK 1': roster([[10, 'US', 'TX'], [10, 'US', null], [1, 'US', 'AK']]),
  '都填了': roster([[25, 'US', 'CA'], [15, 'US', 'NY']]),
  '国家没填 15': roster([[10, 'US', 'TX'], [15, null, null], [1, 'US', 'AK']]),
  '别的国家、没填省': roster([[12, 'GB', null], [30, 'US', 'TX'], [4, null, null]]),
  '全都没填': roster([[23, null, null]]),
};

describe('importPageBlankBands 与导入页显示的留空数档位一致', () => {
  for (const [name, rows] of Object.entries(ROSTERS)) {
    it(name, () => {
      const view = savedListView({ rows, imported_on: '2026-12-01' } as Parameters<typeof savedListView>[0]);
      if (view.blankCells.kind !== 'table') throw new Error('expected the blank-cell table for a list of 10 or more');
      const shown = Object.fromEntries(view.blankCells.rows.map((r) => [r.column, r.count]));
      expect(importPageBlankBands(rows)).toEqual({ country: shown.country, state: shown.state });
    });
  }
});
