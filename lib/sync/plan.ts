/**
 * 云端同步的规则（上线版 L2，规则见 CONTRACT.md「⑧ 上线版契约」）。全部是纯函数，不读时钟、不做 IO。
 *
 * 同步单位是 lib/store.ts 的一个存储键（整份数据）。每个键在本机记着「最后修改时间」和「上次同步时间」：
 * - 只有本机改过 → 上传；只有云端改过 → 下载；
 * - 两边都改过且内容不同 → 冲突，交给学生选保留哪一份（不自动覆盖）；内容相同 → 视为已同步；
 * - 一边没有数据 → 用有数据的那一边。
 */

/** 会同步的存储键。模拟的主办方支持（grants）和 Connect 本地示例不上传。 */
export const SYNC_KEYS = ['profile', 'saved_opportunity_ids', 'journal', 'materials', 'plan_snapshots', 'view_preference'] as const;

export type SyncKey = (typeof SYNC_KEYS)[number];

/** 一边（本机或云端）某个键的状态。`data` 为 null = 这一边没有这个键。时间是 ISO 字符串，null = 不知道。 */
export interface SyncSide {
  data: unknown;
  updated_at: string | null;
}

export type SyncAction = 'none' | 'upload' | 'download' | 'conflict';

export interface SyncDecision {
  key: SyncKey;
  action: SyncAction;
}

/** 空数组、空对象、null 都算「没有数据」。 */
export function isEmptyData(data: unknown): boolean {
  if (data === null || data === undefined) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (typeof data === 'object') return Object.keys(data as object).length === 0;
  return false;
}

/** 结构相等（键顺序无关）。只用于 JSON 数据。 */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => sameData(x, bb[i]));
  }
  const ak = Object.keys(a as object).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const bk = Object.keys(b as object).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ak.length !== bk.length) return false;
  return ak.every((k) => sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** 时间 t 是否晚于上次同步（没有上次同步 = 视为改过；t 未知 = 视为改过，不猜）。 */
function changedSince(t: string | null, lastSynced: string | null): boolean {
  if (lastSynced === null || t === null) return true;
  return t > lastSynced;
}

/** 决定一个键怎么同步。 */
export function decideKey(local: SyncSide, remote: SyncSide | undefined, lastSynced: string | null): SyncAction {
  const localEmpty = isEmptyData(local.data);
  const remoteEmpty = remote === undefined || isEmptyData(remote.data);
  if (localEmpty && remoteEmpty) return 'none';
  if (remoteEmpty) return 'upload';
  if (localEmpty) return 'download';
  if (sameData(local.data, remote!.data)) return 'none';
  const localChanged = changedSince(local.updated_at, lastSynced);
  const remoteChanged = changedSince(remote!.updated_at, lastSynced);
  if (localChanged && remoteChanged) return 'conflict';
  if (localChanged) return 'upload';
  if (remoteChanged) return 'download';
  // 两边都说没改过、内容却不同：说明时间记录不可靠，不猜，交给学生选。
  return 'conflict';
}

/** 为全部同步键做决定。 */
export function planSync(
  local: Record<SyncKey, SyncSide>,
  remote: Partial<Record<SyncKey, SyncSide>>,
  lastSynced: Partial<Record<SyncKey, string | null>>,
): SyncDecision[] {
  return SYNC_KEYS.map((key) => ({ key, action: decideKey(local[key], remote[key], lastSynced[key] ?? null) }));
}

/** 第一次登录时给学生看的上传清单：本机有数据的键及条数（列表为条数，对象为 1）。 */
export function uploadSummary(local: Record<SyncKey, SyncSide>): { key: SyncKey; count: number }[] {
  return SYNC_KEYS.filter((key) => !isEmptyData(local[key].data)).map((key) => ({
    key,
    count: Array.isArray(local[key].data) ? (local[key].data as unknown[]).length : 1,
  }));
}
