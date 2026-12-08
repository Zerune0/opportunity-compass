/**
 * 只给测试用（不是 *.test.ts；不要从页面引用）：指纹的测试向量和常用的快照。全部是虚构数据。
 * fingerprint.test.ts（TS 与独立实现比对）和 evidence-review.db.test.ts（TS 与 PGlite 里跑的迁移比对）共用同一组向量。
 */
import type { EvidenceItem } from '@/lib/types';
import type { EvidenceSnapshot } from './rules';

export const EVIDENCE_REVIEW_MIGRATION = 'evidence_review_0001_requests_and_reviews.sql';

/** 合格、可以提交的快照。 */
export const GOOD_SNAPSHOT: EvidenceSnapshot = {
  title: 'Tide gauge data cleaner',
  kind: 'project',
  skills: ['data_analysis', 'python'],
  url: 'https://projects.example.org/tide-cleaner',
  description: 'A small script that removes sensor spikes from tide gauge readings.',
};

export const GOOD_ITEM: EvidenceItem = {
  id: 'ev-tide-cleaner',
  title: GOOD_SNAPSHOT.title,
  kind: 'project',
  skills: ['python', 'data_analysis', 'python'],
  status: 'self_reported',
  url: GOOD_SNAPSHOT.url,
  description: GOOD_SNAPSHOT.description,
  added_on: '2026-12-01',
};

/**
 * 只在排序上能区分「码位顺序」和「UTF-16 编码单元顺序」的 skills：U+FF5E（全角波浪号，BMP 里靠后）和
 * U+1F600（😀，代理项 D83D 开头）、U+E000（私用区）和 U+10000。按码位：U+E000 < U+FF5E < U+10000 < U+1F600；
 * 按 UTF-16 编码单元（JS 默认的 sort）：U+10000（D800）< U+1F600（D83D）< U+E000 < U+FF5E。
 */
export const ORDER_SENSITIVE_SKILLS = ['\u{1F600}', '～', '\u{10000}', '\ue000'];
export const ORDER_SENSITIVE_SORTED = ['\ue000', '～', '\u{10000}', '\u{1F600}'];

/** 指纹向量：名字 → 快照（有的故意不合格，只比指纹函数本身）。 */
export const FINGERPRINT_VECTORS: Record<string, EvidenceSnapshot> = {
  good: GOOD_SNAPSHOT,
  empty: { title: '', kind: '' as EvidenceSnapshot['kind'], skills: [], url: null, description: null },
  chinese_and_emoji: {
    title: '潮汐数据清洗 🌊',
    kind: 'project',
    skills: ['数据分析', 'python', '🐍'],
    url: 'https://projects.example.org/潮汐',
    description: '用 Python 去掉传感器的尖峰。🌊🌊',
  },
  order_sensitive: { ...GOOD_SNAPSHOT, skills: ORDER_SENSITIVE_SKILLS },
  order_sensitive_sorted: { ...GOOD_SNAPSHOT, skills: ORDER_SENSITIVE_SORTED },
  duplicate_skills: { ...GOOD_SNAPSHOT, skills: ['python', 'python', 'data_analysis'] },
  separators_a: { ...GOOD_SNAPSHOT, title: 'ab', url: null, description: null },
  separators_b: { ...GOOD_SNAPSHOT, title: 'a', url: null, description: 'b' },
  separators_digits: { ...GOOD_SNAPSHOT, title: '3:abc', skills: ['1:', ':', '0:'], description: '12:\n:' },
  blank_description: { ...GOOD_SNAPSHOT, description: ' \t\u3000\n' },
  null_description: { ...GOOD_SNAPSHOT, description: null },
  nfc: { ...GOOD_SNAPSHOT, title: 'Café menu app' },
  nfd: { ...GOOD_SNAPSHOT, title: 'Cafe\u0301 menu app' },
  long_text: { ...GOOD_SNAPSHOT, title: '中'.repeat(120), description: '𝒜'.repeat(1000), skills: Array.from({ length: 20 }, (_, i) => `技能${i}`) },
  case: { ...GOOD_SNAPSHOT, title: 'TIDE GAUGE DATA CLEANER' },
};
