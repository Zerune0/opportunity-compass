/**
 * protectCount：一个计数和它的补集都是 0 或不少于最小组规模时才显示确切数字，否则不显示。
 */
import { describe, expect, it } from 'vitest';
import { MIN_GROUP_SIZE, protectCount } from './protect';

const exact = (count: number) => ({ kind: 'exact', count });
const suppressed = { kind: 'suppressed' };

describe('protectCount', () => {
  it('最小组规模是 10', () => {
    expect(MIN_GROUP_SIZE).toBe(10);
  });

  it('这一组和补集都是 0 或不少于 10 → 确切数字', () => {
    expect(protectCount(0, 0)).toEqual(exact(0));
    expect(protectCount(0, 10)).toEqual(exact(0));
    expect(protectCount(0, 57)).toEqual(exact(0));
    expect(protectCount(10, 20)).toEqual(exact(10));
    expect(protectCount(12, 100)).toEqual(exact(12));
    expect(protectCount(90, 100)).toEqual(exact(90));
    expect(protectCount(100, 100)).toEqual(exact(100));
  });

  it('这一组是 1–9 → 不显示', () => {
    for (const n of [1, 5, 9]) expect(protectCount(n, 100), String(n)).toEqual(suppressed);
  });

  it('补集是 1–9 → 也不显示（否则一减就知道那一小组有几个人）', () => {
    expect(protectCount(91, 100)).toEqual(suppressed);
    expect(protectCount(95, 100)).toEqual(suppressed);
    expect(protectCount(99, 100)).toEqual(suppressed);
  });

  it('总数不到 10：只有总数为 0 时能显示', () => {
    expect(protectCount(0, 5)).toEqual(suppressed);
    expect(protectCount(5, 5)).toEqual(suppressed);
    expect(protectCount(3, 9)).toEqual(suppressed);
  });

  it('可以给别的最小组规模', () => {
    expect(protectCount(3, 10, 3)).toEqual(exact(3));
    expect(protectCount(2, 10, 3)).toEqual(suppressed);
    expect(protectCount(8, 10, 3)).toEqual(suppressed);
  });

  it('输入不合理时一律不显示', () => {
    for (const [count, total] of [
      [-1, 10],
      [11, 10],
      [1.5, 20],
      [Number.NaN, 20],
      [10, Number.POSITIVE_INFINITY],
    ]) {
      expect(protectCount(count, total), `${count}/${total}`).toEqual(suppressed);
    }
  });
});
