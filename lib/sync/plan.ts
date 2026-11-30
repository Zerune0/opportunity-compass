/**
 * 云端同步的规则（上线版 L2，规则见 CONTRACT.md「⑧ 上线版契约」）。全部是纯函数，不读时钟、不做 IO。
 *
 * 同步单位是 lib/store.ts 的一个存储键（整份数据）。判断「改过没有」时两边各用各的记录，不比较不同设备的时钟：
 * - 本机：本机最后修改时间（本机时钟）晚于本机记下的上次同步时间（同一台设备的时钟）→ 本机改过；
 * - 云端：数据库每次写入都发一个全局递增的 revision；当前 revision 和本机上次见到的不同（包括云端那份被删掉）→ 云端改过。
 * 决定：
 * - 只有本机改过 → 上传（本机已删除 = 删除云端那份）；只有云端改过 → 下载（云端已删除 = 删除本机那份）；
 * - 两边都改过且内容不同 → 冲突，交给学生选（不自动覆盖）；内容相同 → 视为已同步；
 * - 这台设备从没和这个账号同步过：本机没有就下载、云端没有就上传，两边都有且不同 = 冲突。
 */

/** 会同步的存储键。模拟的主办方支持（grants）和 Connect 本地示例不上传。 */
export const SYNC_KEYS = ['profile', 'saved_opportunity_ids', 'journal', 'materials', 'plan_snapshots', 'view_preference'] as const;

export type SyncKey = (typeof SYNC_KEYS)[number];

/**
 * 只有学生给了 sync_sensitive 同意才同步的键：规划快照里的说明会写出由身份标签、出生日期推出的结论
 * （如「不满足 low_income 要求」「年龄 15」），不能绕过同意上传。
 */
export const SENSITIVE_SYNC_KEYS: readonly SyncKey[] = ['plan_snapshots'];

/** 本机某个键：data 为 null = 本机没有；updated_at = 本机最后修改时间（null = 不知道）。 */
export interface LocalSide {
  data: unknown;
  updated_at: string | null;
}

/** 云端某个键（undefined = 云端没有这一行）。 */
export interface RemoteSide {
  data: unknown;
  revision: number;
}

/** 本机为这个账号记下的同步状态：上次同步时间（本机时钟）和当时看到的云端 revision（null = 当时云端没有）。 */
export interface KeyState {
  synced_at: string | null;
  seen_revision: number | null;
}

export type SyncAction = 'none' | 'upload' | 'download' | 'conflict' | 'skip';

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

/** 结构相等（键顺序无关；值为 undefined 的键视为不存在）。只用于 JSON 数据。 */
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

/** 决定一个键怎么同步。 */
export function decideKey(local: LocalSide, remote: RemoteSide | undefined, state: KeyState): SyncAction {
  const localEmpty = isEmptyData(local.data);
  const remoteEmpty = remote === undefined || isEmptyData(remote.data);
  if (localEmpty && remoteEmpty) return 'none';
  if (!localEmpty && !remoteEmpty && sameData(local.data, remote!.data)) return 'none';

  const neverSynced = state.synced_at === null;
  if (neverSynced) {
    if (localEmpty) return 'download';
    if (remoteEmpty) return 'upload';
    return 'conflict';
  }

  const localChanged = local.updated_at === null || local.updated_at > state.synced_at!;
  const remoteRevision = remote === undefined ? null : remote.revision;
  const remoteChanged = remoteRevision !== state.seen_revision;
  if (localChanged && remoteChanged) return 'conflict';
  if (localChanged) return 'upload';
  if (remoteChanged) return 'download';
  // 两边都说没改过、内容却不同：记录不可靠，不猜，交给学生选。
  return 'conflict';
}

/** 为全部同步键做决定；没有 sync_sensitive 同意时敏感键为 skip（不上传也不下载）。 */
export function planSync(
  local: Record<SyncKey, LocalSide>,
  remote: Partial<Record<SyncKey, RemoteSide>>,
  state: Partial<Record<SyncKey, KeyState>>,
  allowSensitive: boolean,
): SyncDecision[] {
  return SYNC_KEYS.map((key) => ({
    key,
    action: !allowSensitive && SENSITIVE_SYNC_KEYS.includes(key)
      ? 'skip'
      : decideKey(local[key], remote[key], state[key] ?? { synced_at: null, seen_revision: null }),
  }));
}

/** 第一次和这个账号同步时给学生看的清单：本机有数据的键及条数（列表为条数，对象为 1）。 */
export function uploadSummary(local: Record<SyncKey, LocalSide>, allowSensitive: boolean): { key: SyncKey; count: number }[] {
  return SYNC_KEYS.filter((key) => !isEmptyData(local[key].data) && (allowSensitive || !SENSITIVE_SYNC_KEYS.includes(key))).map(
    (key) => ({ key, count: Array.isArray(local[key].data) ? (local[key].data as unknown[]).length : 1 }),
  );
}
