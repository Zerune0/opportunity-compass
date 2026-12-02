/**
 * 导入名单页面上的**分档计数**（C2 评审后用户的决定）。纯函数、确定性。
 *
 * 为什么：逐格隐藏（互补抑制）挡不住重叠分组的加减（容斥）——例如 40 名学生：12 人只缺笔记本、3 人两样都缺、10 人只缺交通，
 * 设备行 15、交通行 13、有未化解障碍 25 → 15 + 13 − 25 = 3。所以导入名单的页面上**任何学生数或对数都不给确切值**：
 * - 0 → 「0」；1–9 → 「fewer than 10」；n ≥ 10 → 宽度 10 的一档（10–19、20–29……）。
 * - 名单本身的大小（学生数、机会数、对数）可以照实显示（主办方手里有这份文件）。
 * - 由计数算出来的金额（每项措施的小计、总成本、余额）给出档位推出的范围（usdRange）；不涉及计数的金额（固定成本、预算）照实。
 * - 净值 N = G − L 不给数字：只在两个档位不重叠时说「新增多于失去 / 失去多于新增」（compareBands）。
 * 底层计算照旧是确切的；分档只在输出时做一次（导入名单的 lib 输出类型里只有 CountBand / UsdRange，页面拿不到确切数）。
 * 示例场景（虚构数据）的页面照旧显示确切数字，不经过这里。
 */

/** 档宽，也是「少于多少人就只说 fewer than」的界（与最小组规模相同）。 */
export const BAND_WIDTH = 10;

export type CountBand =
  | { kind: 'zero' }
  /** 1 至 BAND_WIDTH − 1。 */
  | { kind: 'fewer_than'; limit: number }
  /** low ≤ n ≤ high，low 是 BAND_WIDTH 的倍数，high = low + BAND_WIDTH − 1。 */
  | { kind: 'range'; low: number; high: number };

/** 确切计数 → 档位。不是非负整数时抛错（调用方的程序错误；不猜）。 */
export function bandCount(n: number): CountBand {
  if (!Number.isInteger(n) || n < 0) throw new Error('bandCount: count must be a non-negative integer.');
  if (n === 0) return { kind: 'zero' };
  if (n < BAND_WIDTH) return { kind: 'fewer_than', limit: BAND_WIDTH };
  const low = Math.floor(n / BAND_WIDTH) * BAND_WIDTH;
  return { kind: 'range', low, high: low + BAND_WIDTH - 1 };
}

/** 档位的上下界（含）。 */
export function bandBounds(b: CountBand): { low: number; high: number } {
  if (b.kind === 'zero') return { low: 0, high: 0 };
  if (b.kind === 'fewer_than') return { low: 1, high: b.limit - 1 };
  return { low: b.low, high: b.high };
}

/** 金额：不涉及计数时确切，否则是范围（美元，四舍五入到分）。 */
export type UsdRange = { kind: 'exact'; usd: number } | { kind: 'range'; low: number; high: number };

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * fixed + Σ（档位里的人数 × 单价）的范围。所有项的单价为 0 或档位是 0 时是确切值。
 * cap（如预算）给出时，上界不超过 cap（方案的成本不会超过预算）；下界已经不小于 cap 时不截。
 */
export function usdRange(fixed: number, terms: readonly { band: CountBand; unit: number }[], cap: number | null = null): UsdRange {
  let low = fixed;
  let high = fixed;
  for (const t of terms) {
    const b = bandBounds(t.band);
    low += b.low * t.unit;
    high += b.high * t.unit;
  }
  if (cap !== null && high > cap && low < cap) high = cap;
  low = round2(low);
  high = round2(high);
  return low === high ? { kind: 'exact', usd: low } : { kind: 'range', low, high };
}

/** budget − 范围（余额）。 */
export function usdRemaining(budget: number, cost: UsdRange): UsdRange {
  if (cost.kind === 'exact') return { kind: 'exact', usd: round2(budget - cost.usd) };
  return { kind: 'range', low: round2(Math.max(0, budget - cost.high)), high: round2(budget - cost.low) };
}

/** 新增 G 与失去 L 的档位比较（不给 N 的数字）。 */
export type NetComparison = 'no_change' | 'gain_exceeds_loss' | 'loss_exceeds_gain' | 'unclear';

export function compareBands(gain: CountBand, loss: CountBand): NetComparison {
  if (gain.kind === 'zero' && loss.kind === 'zero') return 'no_change';
  const g = bandBounds(gain);
  const l = bandBounds(loss);
  if (g.low > l.high) return 'gain_exceeds_loss';
  if (l.low > g.high) return 'loss_exceeds_gain';
  return 'unclear';
}
