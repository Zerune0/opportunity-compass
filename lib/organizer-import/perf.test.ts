/**
 * 「100 行 2 秒」（提案第 6 节第 1 条）：用固定规则生成的名单（不用随机数），
 * 计时「解析 + 校验 + 转成 OrganizerImportRow[] + 转成学生结构」，100 行和上限 2,000 行都要在 2 秒内。
 */
import { describe, expect, it } from 'vitest';
import { COLUMN_NAMES, type ColumnName } from './columns';
import { rosterToStudents } from './convert';
import { importRoster, MAX_FILE_BYTES } from './import';

const COUNTRIES: [string, string][] = [
  ['US', 'CA'],
  ['US', 'NY'],
  ['US', ''],
  ['CA', 'Ontario'],
  ['MX', 'Jalisco'],
  ['', ''],
];
const DEVICES = ['laptop', 'smartphone;home_internet', 'none', '', 'laptop;webcam;tablet', 'desktop'];
const STATUSES = ['high_school_student', 'high_school_student;low_income', '', 'undergraduate;first_generation', 'middle_school_student'];
const TRANSPORT = ['reliable', 'limited', 'none', ''];
const AGE = ['under_13', '13_17', '18_plus', ''];

/** 第 i 行（0 起）：每列按 i 的余数轮换，结果固定。 */
function rowValues(i: number): Record<ColumnName, string> {
  const [country, state] = COUNTRIES[i % COUNTRIES.length];
  return {
    grade: i % 11 === 0 ? '' : String(1 + (i % 17)),
    age_band: AGE[i % AGE.length],
    country,
    state,
    hours_per_week: i % 7 === 0 ? '' : String((i * 3) % 40) + (i % 2 === 0 ? '.5' : ''),
    budget_usd: i % 5 === 0 ? '0' : String((i * 37) % 500),
    transport: TRANSPORT[i % TRANSPORT.length],
    devices: DEVICES[i % DEVICES.length],
    self_reported_status: STATUSES[i % STATUSES.length],
  };
}

function rosterCsv(n: number): string {
  const lines = [COLUMN_NAMES.join(',')];
  for (let i = 0; i < n; i++) {
    const v = rowValues(i);
    lines.push(COLUMN_NAMES.map((name) => v[name]).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function timeImport(n: number) {
  const text = rosterCsv(n);
  expect(text.length).toBeLessThan(MAX_FILE_BYTES);
  const start = performance.now();
  const result = importRoster(text);
  const students = result.status === 'ok' ? rosterToStudents(result.rows) : [];
  const ms = performance.now() - start;
  return { result, students, ms };
}

describe('性能：解析 + 校验 + 转换', () => {
  it('生成的名单是固定的（两次生成完全相同）', () => {
    expect(rosterCsv(100)).toBe(rosterCsv(100));
  });

  it('100 行在 2,000 毫秒内', () => {
    const { result, students, ms } = timeImport(100);
    expect(result.status).toBe('ok');
    expect(students).toHaveLength(100);
    expect(ms).toBeLessThan(2000);
  });

  it('上限 2,000 行也在 2,000 毫秒内', () => {
    const { result, students, ms } = timeImport(2000);
    expect(result.status).toBe('ok');
    expect(students).toHaveLength(2000);
    expect(students[1999].id).toBe('imp-2000');
    expect(ms).toBeLessThan(2000);
  });
});
