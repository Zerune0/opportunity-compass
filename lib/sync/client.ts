/**
 * 在浏览器里执行云端同步（上线版 L2）。规则都在 ./plan.ts 和 ./sensitive.ts（纯函数、有测试）；
 * 这里只做读写：本机 localStorage ↔ Supabase 的 student_store 表（每行 = 一个同步键，按 account_id 隔离）。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadSyncMeta, readJSON, removeKey, saveSyncMeta, writeJSON, type SyncMeta } from '../store';
import type { StudentProfile } from '../types';
import { SYNC_KEYS, isEmptyData, planSync, type KeyState, type LocalSide, type RemoteSide, type SyncDecision, type SyncKey } from './plan';
import { mergeDownloadedProfile, profileForUpload } from './sensitive';

/** 本机各同步键；档案按是否同意同步敏感字段先处理成「会上传的样子」，比较才不会误判。 */
export function readLocalSides(allowSensitive: boolean): Record<SyncKey, LocalSide> {
  const meta = loadSyncMeta();
  const out = {} as Record<SyncKey, LocalSide>;
  for (const key of SYNC_KEYS) {
    let data = readJSON<unknown>(key, null);
    if (key === 'profile' && data && typeof data === 'object') data = profileForUpload(data as StudentProfile, allowSensitive);
    out[key] = { data, updated_at: meta.updated[key] ?? null };
  }
  return out;
}

function keyStates(meta: SyncMeta): Partial<Record<SyncKey, KeyState>> {
  const out: Partial<Record<SyncKey, KeyState>> = {};
  for (const key of SYNC_KEYS) out[key] = { synced_at: meta.synced[key] ?? null, seen_revision: meta.seen[key] ?? null };
  return out;
}

/**
 * 这台设备的同步记录属于哪个账号。不是当前账号（包括从没同步过）时返回 false：界面必须先让学生选择
 * 「把本机数据并进这个账号」或「本机只用这个账号的数据」（bindAccount），不能直接同步——
 * 否则公用电脑上上一个人的数据会被传进下一个人的账号。
 */
export function isBoundTo(accountId: string): boolean {
  return loadSyncMeta().account_id === accountId;
}

/**
 * 把本机同步记录绑定到这个账号，重置同步状态。
 * - merge：保留本机数据；下一次同步时，云端没有的上传、两边都有且不同的列为冲突。
 * - replace：先清掉本机的同步键数据（不影响 grants、Connect 示例等非同步数据），下一次同步全部从云端下载。
 */
export function bindAccount(accountId: string, mode: 'merge' | 'replace'): void {
  if (mode === 'replace') for (const key of SYNC_KEYS) removeKey(key, { track: false });
  const meta = loadSyncMeta();
  saveSyncMeta({ account_id: accountId, updated: mode === 'replace' ? {} : meta.updated, synced: {}, seen: {} });
}

/** 退出时可选：从这台设备清除同步键数据和同步记录（公用电脑）。 */
export function clearSyncedDataFromBrowser(): void {
  for (const key of SYNC_KEYS) removeKey(key, { track: false });
  saveSyncMeta({ account_id: null, updated: {}, synced: {}, seen: {} });
}

export async function fetchRemote(sb: SupabaseClient, accountId: string): Promise<Partial<Record<SyncKey, RemoteSide>>> {
  const { data, error } = await sb.from('student_store').select('key, data, revision').eq('account_id', accountId);
  if (error) throw new Error(error.message);
  const out: Partial<Record<SyncKey, RemoteSide>> = {};
  for (const row of data ?? []) {
    if ((SYNC_KEYS as readonly string[]).includes(row.key)) out[row.key as SyncKey] = { data: row.data, revision: Number(row.revision) };
  }
  return out;
}

/** 上传一个键；本机为空 = 删除云端那一行。返回云端新的 revision（删除后为 null）。 */
async function upload(sb: SupabaseClient, accountId: string, key: SyncKey, data: unknown): Promise<number | null> {
  if (isEmptyData(data)) {
    const { error } = await sb.from('student_store').delete().eq('account_id', accountId).eq('key', key);
    if (error) throw new Error(error.message);
    return null;
  }
  const { data: row, error } = await sb
    .from('student_store')
    .upsert({ account_id: accountId, key, data }, { onConflict: 'account_id,key' })
    .select('revision')
    .single();
  if (error) throw new Error(error.message);
  return Number(row.revision);
}

/** 用云端的一份覆盖本机；云端没有 = 删除本机那份。不记为本机修改。 */
function download(key: SyncKey, remote: RemoteSide | undefined): void {
  if (!remote) {
    removeKey(key, { track: false });
    return;
  }
  let data = remote.data;
  if (key === 'profile' && data && typeof data === 'object') {
    data = mergeDownloadedProfile(data as StudentProfile, readJSON<StudentProfile | null>('profile', null));
  }
  writeJSON(key, data, { track: false });
}

function markSynced(results: { key: SyncKey; revision: number | null }[], now: string): void {
  if (!results.length) return;
  const meta = loadSyncMeta();
  for (const r of results) {
    meta.synced[r.key] = now;
    meta.seen[r.key] = r.revision;
  }
  saveSyncMeta(meta);
}

export interface SyncResult {
  decisions: SyncDecision[];
  /** 两边都改过、内容不同的键：等学生选择。 */
  conflicts: SyncKey[];
}

/** 同步全部键；冲突的键和没同意的敏感键不动。调用前必须 isBoundTo(accountId)。 */
export async function syncAll(sb: SupabaseClient, accountId: string, allowSensitive: boolean): Promise<SyncResult> {
  if (!isBoundTo(accountId)) throw new Error('This browser is not linked to this account yet.');
  const now = new Date().toISOString();
  const local = readLocalSides(allowSensitive);
  const remote = await fetchRemote(sb, accountId);
  const decisions = planSync(local, remote, keyStates(loadSyncMeta()), allowSensitive);
  const done: { key: SyncKey; revision: number | null }[] = [];
  for (const d of decisions) {
    if (d.action === 'upload') done.push({ key: d.key, revision: await upload(sb, accountId, d.key, local[d.key].data) });
    if (d.action === 'download') {
      download(d.key, remote[d.key]);
      done.push({ key: d.key, revision: remote[d.key]?.revision ?? null });
    }
    if (d.action === 'none') done.push({ key: d.key, revision: remote[d.key]?.revision ?? null });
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
    const revision = await upload(sb, accountId, key, readLocalSides(allowSensitive)[key].data);
    markSynced([{ key, revision }], now);
  } else {
    const remote = (await fetchRemote(sb, accountId))[key];
    download(key, remote);
    markSynced([{ key, revision: remote?.revision ?? null }], now);
  }
}
