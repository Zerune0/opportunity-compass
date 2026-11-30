/**
 * 注册时的年龄段（上线版 L3）。只问出生年月，不问日；算出年龄段后不保存出生年月。
 * 纯函数，不读时钟（today 由调用方传入）。生日所在的月份里无法确定是否已过生日，按「还没过」算，
 * 宁可把人算小一岁：这样边界上的 12 岁不会被当成 13 岁放进来。
 */
import type { AgeBand, ISODate } from '../types';

/** 用出生年月和今天算出最小可能的整岁年龄；输入不合法时返回 null。 */
export function minimumAge(birthYear: number, birthMonth: number, today: ISODate): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!m) return null;
  if (!Number.isInteger(birthYear) || !Number.isInteger(birthMonth) || birthMonth < 1 || birthMonth > 12) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (birthYear > year || (birthYear === year && birthMonth > month)) return null;
  // 当月过生日的情况下日期未知：按没过算（month <= birthMonth 时减一）。
  return year - birthYear - (month <= birthMonth ? 1 : 0);
}

/** 年龄段；输入不合法时返回 null（界面要求重新填写）。 */
export function ageBandFrom(birthYear: number, birthMonth: number, today: ISODate): AgeBand | null {
  const age = minimumAge(birthYear, birthMonth, today);
  if (age === null || age > 120) return null;
  if (age < 13) return 'under_13';
  if (age < 18) return '13_17';
  return '18_plus';
}
