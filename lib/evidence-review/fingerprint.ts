/**
 * 证据快照的指纹（= SQL `evidence_review_fingerprint`，同一个算法，parity 测试逐字节比对）：
 *
 *   部件顺序固定：'v1', title, kind, url ?? '', description ?? '', 然后是排序后的每个 skill
 *   每个部件写成「UTF-8 字节数的十进制 + ':' + UTF-8 字节」，全部首尾相接
 *   指纹 = 这串字节的 SHA-256，小写十六进制（64 个字符）
 *
 * - skills 去重（完全相同才算重复）后按码位排序（compareCodePoints；SQL 是 collate "C"）。
 * - description 为 null 或空白（isBlankText）按 ''，与提交时「空白按 null」一致；title / kind 缺失按 ''。
 * - 文字不做大小写或 Unicode 归一：改一个字符指纹就变，原来的审核自动不再对应。
 * - 不用 JSON 拼接：两边的 JSON 转义不保证逐字节一致；长度前缀没有分隔符歧义。
 * 服务端只用自己算的指纹；这里算的只用来和服务端返回的比较（reviewStateOf）。用 Web Crypto，不加依赖。
 */
import { canonicalSkills, isBlankText, type EvidenceSnapshot } from './rules';

export const FINGERPRINT_VERSION = 'v1';

/** 指纹的部件（按顺序）。不是字符串的值按 ''。 */
export function fingerprintParts(snapshot: EvidenceSnapshot): string[] {
  const s: Partial<Record<keyof EvidenceSnapshot, unknown>> = typeof snapshot === 'object' && snapshot !== null ? snapshot : {};
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return [
    FINGERPRINT_VERSION,
    text(s.title),
    text(s.kind),
    text(s.url),
    isBlankText(s.description) ? '' : text(s.description),
    ...canonicalSkills(s.skills),
  ];
}

/** 部件 → 要做摘要的字节（每个部件：UTF-8 字节数的十进制 + ':' + UTF-8 字节）。 */
export function fingerprintBytes(parts: readonly string[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  for (const part of parts) {
    const bytes = encoder.encode(part);
    chunks.push(encoder.encode(`${bytes.length}:`), bytes);
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** 快照的指纹（64 个小写十六进制字符）。 */
export async function evidenceFingerprint(snapshot: EvidenceSnapshot): Promise<string> {
  const bytes = fingerprintBytes(fingerprintParts(snapshot));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
