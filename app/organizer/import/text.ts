/**
 * /organizer/import 与入口提示（/organizer、/organizer/barriers 上和导入有关的几句）取文字的唯一入口。
 *
 * - 客户端组件一律用 useImportText()；服务器组件（元数据、正式模式的入口提示）用 importText。
 * - 以后接 messages/（键并入 messages/en.json 等之后）：useImportText 改成返回 useTranslation().t，
 *   服务器组件里的 importText(...) 换成 <T id=… />（元数据按那时的做法处理）。其他文件不用动。
 *
 * formatImportMessage 与 messages/catalog.ts 的 translate() 行为相同：只替换一次 `{name}`，
 * 值里的 `{…}` 不会再被当成占位符；没有给值的占位符原样保留；数字用 String() 转成文字。
 */
import { IMPORT_MESSAGES, type ImportMessageKey, type ImportMessageValues } from './messages.en';

export type { ImportMessageKey, ImportMessageValues } from './messages.en';

/** 取一句文字：键 + 参数 → 句子。 */
export type ImportText = (key: ImportMessageKey, values?: ImportMessageValues) => string;

export function formatImportMessage(key: ImportMessageKey, values: ImportMessageValues = {}): string {
  return IMPORT_MESSAGES[key].replace(/\{(\w+)\}/g, (token: string, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token,
  );
}

/** 服务器组件用。 */
export const importText: ImportText = formatImportMessage;

/** 客户端组件用（现在只返回英文；见文件头）。 */
export function useImportText(): ImportText {
  return importText;
}
