/**
 * 在浏览器里执行云端同步（上线版 L2）。规则都在 ./plan.ts 和 ./sensitive.ts（纯函数、有测试）；
 * 这里只做读写：本机 localStorage ↔ Supabase 的 student_store 表（每行 = 一个同步键，按 account_id 隔离）。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { STORE_KEYS, loadSyncMeta, readJSON, removeKey, saveSyncMeta, writeJSON, type SyncMeta } from '../store';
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

/**
 * 退出时可选（公用电脑）：从这台设备清除本站存的全部数据和同步记录——不只同步键，
 * 也包括模拟的主办方支持、Connect 本地示例等，和「Your data」页的全部清除一致。
 */
export function clearSyncedDataFromBrowser(): void {
  for (const key of Object.values(STORE_KEYS)) removeKey(key, { track: false });
  saveSyncMeta({ account_id: null, updated: {}, synced: {}, seen: {} });
}

/**
 * 本机有、但还不在账号里的键：从没同步过且本机有数据，或本机修改时间晚于上次同步。
 * 退出并清除前用来提醒（包括没同意敏感同步、所以从不上传的规划快照）。
 */
export function unsyncedKeys(): SyncKey[] {
  const meta = loadSyncMeta();
  return SYNC_KEYS.filter((key) => {
    const synced = meta.synced[key];
    if (!synced) return !isEmptyData(readJSON<unknown>(key, null));
    const updated = meta.updated[key];
    return updated === undefined ? false : updated > synced;
  });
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

/**
 * 有条件地上传一个键：只有云端还是 expected 这个 revision（null = 云端应当没有这一行）时才写，
 * 否则说明别的设备刚写过，返回 stale，由调用方当作冲突处理——两台设备同时上传不会互相覆盖。
 * 本机为空 = 删除云端那一行。成功时返回云端新的 revision（删除后为 null）。
 */
export type UploadResult = { ok: true; revision: number | null } | { ok: false };

export async function upload(
  sb: SupabaseClient,
  accountId: string,
  key: SyncKey,
  data: unknown,
  expected: number | null,
): Promise<UploadResult> {
  const table = () => sb.from('student_store');
  if (isEmptyData(data)) {
    if (expected === null) return { ok: true, revision: null };
    const { data: rows, error } = await table().delete().eq('account_id', accountId).eq('key', key).eq('revision', expected).select('revision');
    if (error) throw new Error(error.message);
    return rows && rows.length ? { ok: true, revision: null } : { ok: false };
  }
  if (expected === null) {
    const { data: row, error } = await table().insert({ account_id: accountId, key, data }).select('revision').single();
    if (error) {
      if (error.code === '23505') return { ok: false }; // 别的设备刚建了这一行
      throw new Error(error.message);
    }
    return { ok: true, revision: Number(row.revision) };
  }
  const { data: rows, error } = await table().update({ data }).eq('account_id', accountId).eq('key', key).eq('revision', expected).select('revision');
  if (error) throw new Error(error.message);
  return rows && rows.length ? { ok: true, revision: Number(rows[0].revision) } : { ok: false };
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
    // A key this browser never edited (e.g. it was only downloaded) has no local change time. Without one, the next
    // sync would count "unknown" as "changed here" and report a conflict whenever the other device changes it — or keep
    // a copy the other device deleted. Once synced, this browser's copy is the synced one, so record the sync time.
    // An edit made while this sync was running has a later time than `now` and is still detected.
    if (!meta.updated[r.key]) meta.updated[r.key] = now;
  }
  saveSyncMeta(meta);
}

export interface SyncResult {
  decisions: SyncDecision[];
  /**
   * 两边都改过、内容不同的键（包括上传时发现别的设备刚写过的键），等学生选择。
   * revision = 给学生看冲突时云端的 revision；选「保留本机」时只在云端仍是这一版时覆盖。
   */
  conflicts: { key: SyncKey; revision: number | null }[];
}

/** 同步全部键；冲突的键和没同意的敏感键不动。调用前必须 isBoundTo(accountId)。 */
export async function syncAll(sb: SupabaseClient, accountId: string, allowSensitive: boolean): Promise<SyncResult> {
  if (!isBoundTo(accountId)) throw new Error('This browser is not linked to this account yet.');
  const now = new Date().toISOString();
  const local = readLocalSides(allowSensitive);
  const remote = await fetchRemote(sb, accountId);
  const decisions = planSync(local, remote, keyStates(loadSyncMeta()), allowSensitive);
  const done: { key: SyncKey; revision: number | null }[] = [];
  const conflicts: SyncResult['conflicts'] = [];
  for (const d of decisions) {
    const remoteRevision = remote[d.key]?.revision ?? null;
    if (d.action === 'upload') {
      const result = await upload(sb, accountId, d.key, local[d.key].data, remoteRevision);
      if (result.ok) done.push({ key: d.key, revision: result.revision });
      else {
        d.action = 'conflict';
        conflicts.push({ key: d.key, revision: (await fetchRemote(sb, accountId))[d.key]?.revision ?? null });
      }
    }
    if (d.action === 'download') {
      download(d.key, remote[d.key]);
      done.push({ key: d.key, revision: remoteRevision });
    }
    if (d.action === 'none') done.push({ key: d.key, revision: remoteRevision });
    if (d.action === 'conflict' && !conflicts.some((c) => c.key === d.key)) conflicts.push({ key: d.key, revision: remoteRevision });
  }
  markSynced(done, now);
  return { decisions, conflicts };
}

/**
 * 学生为一个冲突的键选择保留哪一份：device = 用本机覆盖云端；cloud = 用云端覆盖本机。
 * shownRevision = 显示冲突时云端的 revision。保留本机时，如果云端在这之后又被改过，不覆盖，返回 false（需要重新同步再选）。
 */
export async function resolveConflict(
  sb: SupabaseClient,
  accountId: string,
  key: SyncKey,
  keep: 'device' | 'cloud',
  allowSensitive: boolean,
  shownRevision: number | null,
): Promise<boolean> {
  const now = new Date().toISOString();
  if (keep === 'device') {
    const result = await upload(sb, accountId, key, readLocalSides(allowSensitive)[key].data, shownRevision);
    if (!result.ok) return false;
    markSynced([{ key, revision: result.revision }], now);
    return true;
  }
  const remote = (await fetchRemote(sb, accountId))[key];
  download(key, remote);
  markSynced([{ key, revision: remote?.revision ?? null }], now);
  return true;
}
