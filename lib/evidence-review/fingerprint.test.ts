/**
 * ./fingerprint：与一份独立写的实现（node:crypto + Buffer）逐个向量比对；长度前缀没有分隔符歧义；
 * skills 的顺序按码位、去重；空白 description 与 null 相同；不做大小写或 Unicode 归一。
 * 与数据库的逐字节比对在 ./evidence-review.db.test.ts。
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { evidenceFingerprint, fingerprintBytes, fingerprintParts } from './fingerprint';
import { FINGERPRINT_VECTORS, GOOD_ITEM, GOOD_SNAPSHOT, ORDER_SENSITIVE_SORTED, ORDER_SENSITIVE_SKILLS } from './test-fixtures';
import { snapshotOf, type EvidenceSnapshot } from './rules';

/** 独立实现：不用 ./fingerprint 的任何函数。skills 按码位排序用 Array.from 拆成码点数组逐个比较。 */
function reference(s: EvidenceSnapshot): string {
  const byCodePoint = (a: string, b: string) => {
    const x = Array.from(a, (c) => c.codePointAt(0) as number);
    const y = Array.from(b, (c) => c.codePointAt(0) as number);
    for (let i = 0; i < Math.min(x.length, y.length); i += 1) if (x[i] !== y[i]) return x[i] - y[i];
    return x.length - y.length;
  };
  const blank = (d: string | null) => d === null || /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*$/.test(d);
  const parts = ['v1', s.title, s.kind, s.url ?? '', blank(s.description) ? '' : (s.description as string), ...[...new Set(s.skills)].sort(byCodePoint)];
  const buf = Buffer.concat(parts.flatMap((p) => [Buffer.from(`${Buffer.byteLength(p, 'utf8')}:`, 'utf8'), Buffer.from(p, 'utf8')]));
  return createHash('sha256').update(buf).digest('hex');
}

describe('evidenceFingerprint', () => {
  it('matches an independent implementation on every vector', async () => {
    for (const [name, snap] of Object.entries(FINGERPRINT_VECTORS)) {
      const fp = await evidenceFingerprint(snap);
      expect(fp, name).toMatch(/^[0-9a-f]{64}$/);
      expect(fp, name).toBe(reference(snap));
    }
  });

  it('is the SHA-256 of the length-prefixed parts in the fixed order', async () => {
    const snap: EvidenceSnapshot = { title: 'T', kind: 'course', skills: ['b', 'a'], url: null, description: null };
    expect(fingerprintParts(snap)).toEqual(['v1', 'T', 'course', '', '', 'a', 'b']);
    expect(Buffer.from(fingerprintBytes(fingerprintParts(snap))).toString('utf8')).toBe('2:v11:T6:course0:0:1:a1:b');
    expect(await evidenceFingerprint(snap)).toBe(createHash('sha256').update('2:v11:T6:course0:0:1:a1:b').digest('hex'));
    // 长度按 UTF-8 字节数：「中」3 个字节，😀 4 个字节。
    expect(Buffer.from(fingerprintBytes(['中', '😀'])).toString('utf8')).toBe('3:中4:😀');
  });

  it('has no separator ambiguity', async () => {
    const a = await evidenceFingerprint(FINGERPRINT_VECTORS.separators_a);
    const b = await evidenceFingerprint(FINGERPRINT_VECTORS.separators_b);
    expect(a).not.toBe(b);
  });

  it('sorts skills by code point (not UTF-16 units) and ignores duplicates and input order', async () => {
    expect([...ORDER_SENSITIVE_SKILLS].sort()).not.toEqual(ORDER_SENSITIVE_SORTED); // 默认 sort 的顺序确实不同
    expect(fingerprintParts(FINGERPRINT_VECTORS.order_sensitive).slice(5)).toEqual(ORDER_SENSITIVE_SORTED);
    expect(await evidenceFingerprint(FINGERPRINT_VECTORS.order_sensitive)).toBe(await evidenceFingerprint(FINGERPRINT_VECTORS.order_sensitive_sorted));
    expect(await evidenceFingerprint(FINGERPRINT_VECTORS.duplicate_skills)).toBe(
      await evidenceFingerprint({ ...GOOD_SNAPSHOT, skills: ['data_analysis', 'python'] }),
    );
  });

  it('treats a blank description like null, and changes on any character (no case or Unicode folding)', async () => {
    expect(await evidenceFingerprint(FINGERPRINT_VECTORS.blank_description)).toBe(await evidenceFingerprint(FINGERPRINT_VECTORS.null_description));
    expect(await evidenceFingerprint(FINGERPRINT_VECTORS.nfc)).not.toBe(await evidenceFingerprint(FINGERPRINT_VECTORS.nfd));
    expect(await evidenceFingerprint(FINGERPRINT_VECTORS.case)).not.toBe(await evidenceFingerprint(GOOD_SNAPSHOT));
    const base = await evidenceFingerprint(GOOD_SNAPSHOT);
    for (const change of [
      { title: `${GOOD_SNAPSHOT.title} ` },
      { kind: 'portfolio' as const },
      { skills: ['python'] },
      { url: `${GOOD_SNAPSHOT.url}/` },
      { url: null },
      { description: `${GOOD_SNAPSHOT.description}.` },
    ]) {
      expect(await evidenceFingerprint({ ...GOOD_SNAPSHOT, ...change }), JSON.stringify(change)).not.toBe(base);
    }
  });

  it('a snapshot of an evidence item has the same fingerprint as the canonical snapshot', async () => {
    expect(await evidenceFingerprint(snapshotOf(GOOD_ITEM))).toBe(await evidenceFingerprint(GOOD_SNAPSHOT));
  });
});
