/**
 * 在浏览器里执行云端同步（上线版 L2）。规则都在 ./plan.ts 和 ./sensitive.ts（纯函数、有测试）；
 * 这里只做读写：本机 localStorage ↔ Supabase 的 student_store 表（每行 = 一个同步键，按 account_id 隔离）。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadSyncMeta, readJSON, saveSyncMeta, writeJSON } from '../store';
import type { StudentProfile } from '../types';
import { SYNC_KEYS, planSync, type SyncDecision, type SyncKey, type SyncSide } from './plan';
import { mergeDownloadedProfile, profileForUpload } from './sensitive';

/** 本机各同步键的数据；档案按是否同意同步敏感字段先处理成「会上传的样子」，比较才不会误判。 */
export function readLocalSides(allowSensitive: boolean): Record<SyncKey, SyncSide> {
  const meta = loadSyncMeta();
  const out = {} as Record<SyncKey, SyncSide>;
  for (const key of SYNC_KEYS) {
    let data = readJSON<unknown>(key, null);
    if (key === 'profile' && data && typeof data === 'object') data = profileForUpload(data as StudentProfile, allowSensitive);
    out[key] = { data, updated_at: meta.updated[key] ?? null };
  }
  return out;
}

export async function fetchRemote(sb: SupabaseClient, accountId: string): Promise<Partial<Record<SyncKey, SyncSide>>> {
  const { data, error } = await sb.from('student_store').select('key, data, updated_at').eq('account_id', accountId);
  if (error) throw new Error(error.message);
  const out: Partial<Record<SyncKey, SyncSide>> = {};
  for (const row of data ?? []) {
    if ((SYNC_KEYS as readonly string[]).includes(row.key)) out[row.key as SyncKey] = { data: row.data, updated_at: row.updated_at };
  }
  return out;
}

async function upload(sb: SupabaseClient, accountId: string, key: SyncKey, local: SyncSide, now: string): Promise<void> {
  const { error } = await sb
    .from('student_store')
    .upsert({ account_id: accountId, key, data: local.data, updated_at: local.updated_at ?? now }, { onConflict: 'account_id,key' });
  if (error) throw new Error(error.message);
}

function download(key: SyncKey, remote: SyncSide): void {
  let data = remote.data;
  if (key === 'profile' && data && typeof data === 'object') {
    data = mergeDownloadedProfile(data as StudentProfile, readJSON<StudentProfile | null>('profile', null));
  }
  writeJSON(key, data, { track: false });
}

function markSynced(keys: SyncKey[], now: string): void {
  if (!keys.length) return;
  const meta = loadSyncMeta();
  for (const key of keys) meta.synced[key] = now;
  saveSyncMeta(meta);
}

export interface SyncResult {
  decisions: SyncDecision[];
  /** 两边都改过、内容不同的键：等学生选择。 */
  conflicts: SyncKey[];
}

/** 同步全部键；冲突的键不动，返回给界面。 */
export async function syncAll(sb: SupabaseClient, accountId: string, allowSensitive: boolean): Promise<SyncResult> {
  const now = new Date().toISOString();
  const local = readLocalSides(allowSensitive);
  const remote = await fetchRemote(sb, accountId);
  const decisions = planSync(local, remote, loadSyncMeta().synced);
  const done: SyncKey[] = [];
  for (const d of decisions) {
    if (d.action === 'upload') await upload(sb, accountId, d.key, local[d.key], now);
    if (d.action === 'download') download(d.key, remote[d.key]!);
    if (d.action !== 'conflict') done.push(d.key);
  }
  markSynced(done, now);
  return { decisions, conflicts: decisions.filter((d) => d.action === 'conflict').map((d) => d.key) };
}

/** 学生为一个冲突的键选择保留哪一份：device = 用本机覆盖云端；cloud = 用云端覆盖本机。 */
export async function resolveConflict(
  sb: SupabaseClient,
  accountId: string,
  key: SyncKey,
  keep: 'device' | 'cloud',
  allowSensitive: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  if (keep === 'device') {
    await upload(sb, accountId, key, { ...readLocalSides(allowSensitive)[key], updated_at: now }, now);
  } else {
    const remote = (await fetchRemote(sb, accountId))[key];
    if (remote) download(key, remote);
  }
  markSynced([key], now);
}
