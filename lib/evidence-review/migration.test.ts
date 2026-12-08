/**
 * evidence_review_0001 的文本与 ./rules 的一致性：只读 SQL 文本，不跑数据库（跑数据库的在 ./evidence-review.db.test.ts）。
 * - 全部 `raise exception 'evidence_review:<code>'` 的代码集合 = EVIDENCE_REVIEW_ERROR_CODES；上限 = EVIDENCE_REVIEW_LIMITS；
 * - 表约束和函数里写死的清单（状态、原因、kind、决定）= TS 的清单；kind = lib/types.ts 的 EvidenceKind；
 * - 空白、链接里的码点 = BLANK_CODE_POINTS（+ 控制字符）；长度与数量上限 = EVIDENCE_REVIEW_MAX；
 * - 审核记录的 action 清单 = connect_0001 的清单 + review_evidence（逐项照抄，没有删）；
 * - 每个函数都 set search_path = ''、收回 public 和 anon；只有八个客户端函数给 authenticated；没有任何授权给 anon / public；
 *   表收回全部权限、开 RLS、不建策略；不用 connect: 的代码。
 * 失败时：SQL 和 TS 要一起改。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REVIEW_LOG_ACTIONS, REVIEW_LOG_TARGET_KINDS } from '@/lib/connect/cloud/rules';
import { EVIDENCE_KINDS } from '@/lib/validation';
import {
  BLANK_CODE_POINTS,
  EVIDENCE_REVIEW_DECISIONS,
  EVIDENCE_REVIEW_ERROR_CODES,
  EVIDENCE_REVIEW_LIMITS,
  EVIDENCE_REVIEW_MAX,
  EVIDENCE_REVIEW_REASONS,
  EVIDENCE_REVIEW_STATUSES,
} from './rules';
import { EVIDENCE_REVIEW_MIGRATION } from './test-fixtures';

const DIR = join(__dirname, '../../supabase/migrations');
const RAW = readFileSync(join(DIR, EVIDENCE_REVIEW_MIGRATION), 'utf8');
/** 去掉 `--` 注释（SQL 的字符串里没有 `--`）。 */
const stripComments = (s: string) => s.replace(/--[^\n]*/g, '');
const SQL = stripComments(RAW);

const literals = (s: string) => [...s.matchAll(/'([^']*)'/g)].map((m) => m[1]);
const sorted = (xs: readonly string[]) => [...xs].sort();

interface SqlFunction {
  name: string;
  args: string;
  header: string;
  body: string;
}

const FUNCTIONS: SqlFunction[] = [...SQL.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)([\s\S]*?)\$\$([\s\S]*?)\$\$;/g)].map((m) => ({
  name: m[1],
  args: m[2],
  header: m[3],
  body: m[4],
}));

function fn(name: string): SqlFunction {
  const f = FUNCTIONS.find((x) => x.name === name);
  if (!f) throw new Error(`function ${name} not found`);
  return f;
}

/** 一条 `add constraint <name> check (...)` 的正文（到下一个分号）。 */
function constraint(name: string): string {
  const m = SQL.match(new RegExp(`add constraint ${name}\\s+check \\(([\\s\\S]*?)\\);`));
  if (!m) throw new Error(`constraint ${name} not found`);
  return m[1];
}

const CLIENT_FUNCTIONS = [
  'evidence_review_limit',
  'evidence_review_submit',
  'evidence_review_withdraw',
  'evidence_review_withdraw_all',
  'evidence_review_my_requests',
  'evidence_review_queue',
  'evidence_review_decide',
  'evidence_review_log',
];

describe('evidence_review_0001: codes and limits', () => {
  it('the error codes raised are exactly EVIDENCE_REVIEW_ERROR_CODES, and no connect: codes', () => {
    const raised = new Set([...SQL.matchAll(/raise exception 'evidence_review:([a-z_]+)'/g)].map((m) => m[1]));
    expect(sorted([...raised])).toEqual(sorted(EVIDENCE_REVIEW_ERROR_CODES));
    expect(SQL).not.toMatch(/raise exception 'connect:/);
    expect(SQL).not.toMatch(/raise exception '(?!evidence_review:)/);
  });

  it('the daily limit = EVIDENCE_REVIEW_LIMITS', () => {
    const body = fn('evidence_review_limit').body;
    const pairs = [...body.matchAll(/p_key = '(\w+)' then\s+return (\d+);/g)].map((m) => [m[1], Number(m[2])]);
    expect(Object.fromEntries(pairs)).toEqual(EVIDENCE_REVIEW_LIMITS);
    expect(fn('evidence_review_submit').body).toMatch(/public\.evidence_review_limit\('requests_per_day'\)/);
  });
});

describe('evidence_review_0001: lists', () => {
  it('statuses, reasons and kinds in the table constraints', () => {
    expect(sorted(literals(constraint('evidence_review_requests_status_check')))).toEqual(sorted(EVIDENCE_REVIEW_STATUSES));
    expect(sorted(literals(constraint('evidence_review_requests_reason_check')))).toEqual(sorted(EVIDENCE_REVIEW_REASONS));
    const kinds = literals(constraint('evidence_review_requests_kind_check')).filter((k) => k !== 'kind');
    expect(sorted(kinds)).toEqual(sorted(EVIDENCE_KINDS));
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it('the lists written inside the functions', () => {
    const submit = fn('evidence_review_submit').body;
    const kinds = submit.match(/v_kind not in \(([^)]*)\)/);
    expect(sorted(literals(kinds?.[1] ?? ''))).toEqual(sorted(EVIDENCE_KINDS));
    const decide = fn('evidence_review_decide').body;
    expect(sorted(literals(decide.match(/p_decision not in \(([^)]*)\)/)?.[1] ?? ''))).toEqual(sorted(EVIDENCE_REVIEW_DECISIONS));
    expect(sorted(literals(decide.match(/p_reason not in \(([^)]*)\)/)?.[1] ?? ''))).toEqual(sorted(EVIDENCE_REVIEW_REASONS));
  });

  it('the snapshot keys (sorted with collate "C") are the five contract fields', () => {
    const m = fn('evidence_review_submit').body.match(/is distinct from array\[([^\]]*)\]::text\[\]/);
    expect(literals(m?.[1] ?? '')).toEqual(['description', 'kind', 'skills', 'title', 'url']);
    const built = fn('evidence_review_submit').body.match(/v_snapshot := jsonb_build_object\(([\s\S]*?)\);/)?.[1] ?? '';
    expect(sorted(literals(built))).toEqual(['description', 'kind', 'skills', 'title', 'url']);
  });

  it('limits = EVIDENCE_REVIEW_MAX', () => {
    const submit = fn('evidence_review_submit').body;
    expect(submit).toMatch(new RegExp(`char_length\\(p_evidence_id\\) not between 1 and ${EVIDENCE_REVIEW_MAX.evidence_id}\\b`));
    expect(submit).toMatch(new RegExp(`char_length\\(v_title\\) not between 1 and ${EVIDENCE_REVIEW_MAX.title}\\b`));
    expect(submit).toMatch(new RegExp(`cardinality\\(v_skills\\) > ${EVIDENCE_REVIEW_MAX.skills}\\b`));
    expect(submit).toMatch(new RegExp(`char_length\\(s\\.skill\\) not between 1 and ${EVIDENCE_REVIEW_MAX.skill}\\b`));
    expect(submit).toMatch(new RegExp(`char_length\\(v_description\\) > ${EVIDENCE_REVIEW_MAX.description}\\b`));
    expect(fn('evidence_review_url_ok').body).toMatch(new RegExp(`between 9 and ${EVIDENCE_REVIEW_MAX.url}\\b`));
    expect(fn('evidence_review_decide').body).toMatch(new RegExp(`char_length\\(v_note\\) > ${EVIDENCE_REVIEW_MAX.note}\\b`));
    expect(constraint('evidence_review_requests_evidence_id_check')).toMatch(new RegExp(`between 1 and ${EVIDENCE_REVIEW_MAX.evidence_id}\\b`));
  });

  it('the blank and url character sets = BLANK_CODE_POINTS (+ control characters for urls)', () => {
    const chrs = (body: string) => [...body.matchAll(/chr\((\d+)\)/g)].map((m) => Number(m[1]));
    expect(chrs(fn('evidence_review_is_blank').body)).toEqual([...BLANK_CODE_POINTS]);
    const url = chrs(fn('evidence_review_url_ok').body);
    const controls = [...Array.from({ length: 31 }, (_, i) => i + 1), 0x7f];
    expect([...url].sort((a, b) => a - b)).toEqual([...new Set([...BLANK_CODE_POINTS, ...controls])].sort((a, b) => a - b));
    expect(new Set(url).size).toBe(url.length);
  });

  it('the review log action list = connect_0001 + review_evidence; target kinds + evidence_request; daily kinds + evidence_review', () => {
    const actions = literals(constraint('connect_review_log_action_check'));
    expect(actions).toEqual([...REVIEW_LOG_ACTIONS, 'review_evidence']);
    expect(literals(constraint('connect_review_log_target_kind_check'))).toEqual([...REVIEW_LOG_TARGET_KINDS, 'evidence_request']);
    const connect1 = stripComments(readFileSync(join(DIR, 'connect_0001_publishers_and_quests.sql'), 'utf8'));
    const daily = connect1.match(/kind text not null check \(kind in \(([^)]*)\)\)/);
    expect(literals(constraint('connect_daily_counts_kind_check'))).toEqual([...literals(daily?.[1] ?? ''), 'evidence_review']);
  });
});

describe('evidence_review_0001: permissions', () => {
  it('every function sets search_path = "" and revokes public and anon', () => {
    expect(FUNCTIONS.length).toBeGreaterThanOrEqual(CLIENT_FUNCTIONS.length + 4);
    for (const f of FUNCTIONS) {
      expect(f.header, f.name).toMatch(/set search_path = ''/);
      expect(SQL, f.name).toMatch(new RegExp(`revoke all on function public\\.${f.name}\\([^)]*\\) from public;`));
      expect(SQL, f.name).toMatch(new RegExp(`revoke all on function public\\.${f.name}\\([^)]*\\) from anon;`));
    }
  });

  it('only the eight client functions are granted, only to authenticated, and they are security definer', () => {
    const granted = [...SQL.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to (\w+);/g)].map((m) => [m[1], m[2]]);
    expect(sorted(granted.map((g) => g[0]))).toEqual(sorted(CLIENT_FUNCTIONS));
    for (const [, role] of granted) expect(role).toBe('authenticated');
    for (const name of CLIENT_FUNCTIONS) expect(fn(name).header, name).toMatch(/security definer/);
    for (const f of FUNCTIONS.filter((x) => !CLIENT_FUNCTIONS.includes(x.name))) {
      expect(SQL, f.name).toMatch(new RegExp(`revoke all on function public\\.${f.name}\\([^)]*\\) from authenticated;`));
    }
    expect(SQL).not.toMatch(/grant [^;]* to (anon|public)\b/);
    expect(SQL).not.toMatch(/grant (select|insert|update|delete|all)[^;]* on (table )?public\.evidence_review_requests/);
  });

  it('the table: RLS on, everything revoked, no policies', () => {
    expect(SQL).toMatch(/alter table public\.evidence_review_requests enable row level security;/);
    expect(SQL).toMatch(/revoke all on public\.evidence_review_requests from anon, authenticated;/);
    expect(SQL).not.toMatch(/create policy [^;]* on public\.evidence_review_requests/);
  });

  it('evidence_request log rows are hidden from direct reads by both the replaced and a restrictive policy; daily counts stay readable', () => {
    expect(SQL).toMatch(
      /create policy "connect_review_log: reviewers read" on public\.connect_review_log\s+for select to authenticated using \(public\.connect_is_reviewer\(\) and target_kind <> 'evidence_request'\);/,
    );
    expect(SQL).toMatch(/as restrictive for select to anon, authenticated using \(target_kind <> 'evidence_request'\);/);
    // 每日计数不再挡：学生要读自己的 evidence_review 次数（fetchUsedToday）；第一版的那条策略在旧库上删掉。
    expect(SQL).not.toMatch(/create policy [^;]* on public\.connect_daily_counts/);
    expect(SQL).toMatch(/drop policy if exists "connect_daily_counts: no evidence_review rows" on public\.connect_daily_counts;/);
  });

  it('the stop-sharing trigger ignores reviewer lock / unlock and needs sharing off plus (was on or row cleared)', () => {
    const m = SQL.match(/create trigger evidence_review_talent_stopped after update on public\.connect_talent_settings\s+for each row\s+when \(([\s\S]*?)\)\s+execute function/);
    const when = (m?.[1] ?? '').replace(/\s+/g, ' ');
    expect(when).toContain('old.locked_by_review is not distinct from new.locked_by_review');
    expect(when).toContain('and not new.sharing_on');
    expect(when).toContain('old.sharing_on or');
    for (const part of ['not new.share_skills', 'not new.share_interests', 'not new.share_evidence', 'not new.share_note', "new.skills = '[]'::jsonb", "new.interests = '[]'::jsonb", "new.evidence = '[]'::jsonb", 'new.collaboration_note is null']) {
      expect(when, part).toContain(part);
    }
  });

  it('the fingerprint is computed by the server only (the submit function never reads a fingerprint from the input)', () => {
    const body = fn('evidence_review_submit').body;
    expect(body).toMatch(/v_fingerprint := public\.evidence_review_fingerprint\(v_snapshot\);/);
    expect(body).not.toMatch(/p_snapshot\s*->>?\s*'fingerprint'/);
    expect(fn('evidence_review_fingerprint').body).toMatch(/collate "C"/);
    expect(fn('evidence_review_fingerprint').body).toMatch(/sha256/);
  });
});
