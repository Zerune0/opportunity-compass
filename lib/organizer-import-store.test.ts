/**
 * 上线版契约（C1 / C2，2026-12-01）：Scenario.origin + scenarioOrigin，以及主办方导入名单的存储键 organizer_import。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { buildBackup, collectBackupData } from './backup';
import {
  STORE_KEYS,
  TRACKED_SYNC_KEYS,
  clearAll,
  clearOrganizerImport,
  loadOrganizerImport,
  loadSyncMeta,
  saveOrganizerImport,
  saveProfile,
  storageKey,
} from './store';
import { SYNC_KEYS } from './sync/plan';
import { scenarioOrigin, type OrganizerImportRecord, type OrganizerImportRow, type Scenario } from './types';

function installFakeWindow(): Map<string, string> {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage: storage };
  return data;
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

const ROW_FULL: OrganizerImportRow = {
  row: 2,
  grade: 10,
  age_band: '13_17',
  country: 'US',
  state: 'CA',
  hours_per_week_available: 4,
  budget_usd: 0,
  transport_level: 'limited',
  devices: ['smartphone'],
  statuses: ['first_generation'],
};

const ROW_BLANK: OrganizerImportRow = {
  row: 3,
  grade: null,
  age_band: null,
  country: null,
  state: null,
  hours_per_week_available: null,
  budget_usd: null,
  transport_level: null,
  devices: [],
  statuses: null,
};

const RECORD: OrganizerImportRecord = { imported_on: '2026-12-01', rows: [ROW_FULL, ROW_BLANK] };
const KEY = 'oc:v1:organizer_import';

const BASE_SCENARIO: Scenario = {
  id: 's',
  title: 't',
  is_sample: true,
  evaluation_date: '2026-12-01',
  students: [],
  opportunities: [],
  interventions: [],
  budget_usd: 0,
};

describe('scenarioOrigin', () => {
  it('缺省 → sample；sample → sample；imported → imported', () => {
    expect(scenarioOrigin(BASE_SCENARIO)).toBe('sample');
    expect(scenarioOrigin({ ...BASE_SCENARIO, origin: 'sample' })).toBe('sample');
    const imported: Scenario = { ...BASE_SCENARIO, is_sample: false, origin: 'imported' };
    expect(scenarioOrigin(imported)).toBe('imported');
  });

  it('运行时的非法值（如旧数据）按 sample 处理', () => {
    expect(scenarioOrigin({ origin: 'other' } as unknown as Scenario)).toBe('sample');
  });
});

describe('store：organizer_import', () => {
  it('完整键名遵循 oc:v1: 命名', () => {
    expect(storageKey(STORE_KEYS.organizerImport)).toBe(KEY);
  });

  it('SSR：读返回 null，写返回 false，清除不崩', () => {
    expect(loadOrganizerImport()).toBeNull();
    expect(saveOrganizerImport(RECORD)).toBe(false);
    expect(() => clearOrganizerImport()).not.toThrow();
  });

  it('往返：写入后原样读回；清除后为 null', () => {
    const data = installFakeWindow();
    expect(loadOrganizerImport()).toBeNull();
    expect(saveOrganizerImport(RECORD)).toBe(true);
    expect(data.has(KEY)).toBe(true);
    expect(loadOrganizerImport()).toEqual(RECORD);
    clearOrganizerImport();
    expect(data.has(KEY)).toBe(false);
    expect(loadOrganizerImport()).toBeNull();
  });

  it('只存 imported_on 和 rows（多余字段不写）', () => {
    const data = installFakeWindow();
    saveOrganizerImport({ ...RECORD, extra: 'x' } as unknown as OrganizerImportRecord);
    expect(Object.keys(JSON.parse(data.get(KEY)!)).sort()).toEqual(['imported_on', 'rows']);
  });

  it('存的值不合法 → 读取返回 null（整份无效，不部分修复）', () => {
    const data = installFakeWindow();
    const bad: unknown[] = [
      '{not json',
      '42',
      'null',
      '[]',
      JSON.stringify({ rows: [ROW_FULL] }),
      JSON.stringify({ imported_on: '2026-13-01', rows: [] }),
      JSON.stringify({ imported_on: ' 2026-12-01', rows: [] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: {} }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [ROW_FULL, { ...ROW_BLANK, row: 1 }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, row: 2.5 }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, age_band: 'adult' }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, devices: ['car'] }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, statuses: 'low_income' }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, transport_level: 'bus' }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, budget_usd: -1 }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, hours_per_week_available: '4' }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, country: 1 }] }),
      JSON.stringify({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, grade: undefined }] }),
    ];
    for (const raw of bad) {
      data.set(KEY, raw as string);
      expect(loadOrganizerImport(), String(raw)).toBeNull();
    }
  });

  it('形状不对的记录不写入', () => {
    const data = installFakeWindow();
    expect(saveOrganizerImport({ imported_on: 'yesterday', rows: [] })).toBe(false);
    expect(saveOrganizerImport({ imported_on: '2026-12-01', rows: [{ ...ROW_FULL, row: 0 }] })).toBe(false);
    expect(data.has(KEY)).toBe(false);
  });

  it('clearAll 会清掉', () => {
    const data = installFakeWindow();
    saveOrganizerImport(RECORD);
    clearAll();
    expect(data.has(KEY)).toBe(false);
    expect(loadOrganizerImport()).toBeNull();
  });

  it('不在 SYNC_KEYS / TRACKED_SYNC_KEYS，写入不记同步修改时间', () => {
    expect(SYNC_KEYS as readonly string[]).not.toContain(STORE_KEYS.organizerImport);
    expect(TRACKED_SYNC_KEYS as readonly string[]).not.toContain(STORE_KEYS.organizerImport);
    installFakeWindow();
    saveOrganizerImport(RECORD);
    expect(Object.keys(loadSyncMeta().updated)).not.toContain(STORE_KEYS.organizerImport);
  });

  it('不进备份 / 导出', () => {
    installFakeWindow();
    saveProfile({ id: 'p1', is_sample: true, display_name: 'Sample', evidence: [] });
    saveOrganizerImport(RECORD);
    const data = collectBackupData();
    expect(Object.keys(data)).not.toContain(STORE_KEYS.organizerImport);
    const text = JSON.stringify(buildBackup(data, '2026-12-01'));
    expect(text).not.toContain('organizer_import');
    expect(text).not.toContain('first_generation');
    expect(text).toContain('p1');
  });
});
