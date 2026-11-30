/**
 * 敏感字段（上线版 L2 / L3）：出生日期、身份标签、交通备注。学生给了 sync_sensitive 同意之前只留在本机。
 * 纯函数：上传前去掉这些字段；从云端下载时把本机已有的这些字段保留回去。
 */
import type { StudentProfile } from '../types';

/** 档案里的敏感字段。 */
export const SENSITIVE_PROFILE_FIELDS = ['birth_date', 'statuses'] as const;

/** 上传前处理档案：没有同意时去掉敏感字段和交通备注。不改输入。 */
export function profileForUpload(profile: StudentProfile, allowSensitive: boolean): StudentProfile {
  if (allowSensitive) return profile;
  const copy = { ...profile } as Record<string, unknown>;
  for (const field of SENSITIVE_PROFILE_FIELDS) delete copy[field];
  if (profile.transport && typeof profile.transport === 'object') {
    const transport = { ...profile.transport } as Record<string, unknown>;
    delete transport.note;
    copy.transport = transport;
  }
  return copy as unknown as StudentProfile;
}

/**
 * 下载的档案与本机档案合并：云端没有的敏感字段（因为当时没同意上传）用本机的值补回，
 * 这样下载不会把学生在本机填的出生日期、身份标签、交通备注抹掉。只在同一份档案（id 相同）时补回。
 */
export function mergeDownloadedProfile(remote: StudentProfile, local: StudentProfile | null): StudentProfile {
  if (!local || local.id !== remote.id) return remote;
  const merged = { ...remote } as Record<string, unknown>;
  const localRec = local as unknown as Record<string, unknown>;
  for (const field of SENSITIVE_PROFILE_FIELDS) {
    if (!(field in merged) && field in localRec) merged[field] = localRec[field];
  }
  const rt = remote.transport as Record<string, unknown> | null | undefined;
  const lt = local.transport as Record<string, unknown> | null | undefined;
  if (rt && lt && !('note' in rt) && 'note' in lt) merged.transport = { ...rt, note: lt.note };
  return merged as unknown as StudentProfile;
}
