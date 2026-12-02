/**
 * 主办方页面（导入页、导入名单上的两份报告、入口提示）取文字的服务器端安全入口。
 *
 * - 英文源在 ./messages.en（IMPORT_MESSAGES）。messages/ 里的三语字典由负责翻译的同学维护，按批次并入这些键。
 * - 一个键只有在「字典里有它，而且字典里的英文和这里的英文源一字不差」时才用字典的翻译（isImportKeyTranslated）。
 *   其余情况——新键还没并入字典，或者英文源改过、译文已经过期——一律显示这里的英文源，三种语言都一样。
 *   所以新加或改写一句文案不需要先动 messages/；等字典跟上之后，这个键自动换成翻译。
 * - 客户端组件用 ./use-import-text 的 useImportText()（跟随站点语言）；服务器组件里要跟随语言的可见文字用
 *   ./import-t 的 <ImportT id=… />；元数据和纯呈现函数用 importText / formatImportMessage（英文）。
 *
 * 参数只替换一次 `{name}`：值里的 `{…}` 不会再被当成占位符；没有给值的占位符原样保留；数字用 String() 转成文字。
 */
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { IMPORT_MESSAGES, type ImportMessageKey, type ImportMessageValues } from './messages.en';

export type { ImportMessageKey, ImportMessageValues } from './messages.en';

/** 取文字的函数：key 必须是目录里的键。 */
export type ImportText = (key: ImportMessageKey, values?: ImportMessageValues) => string;

/**
 * 字典里有这个键，且字典的英文与英文源一致（译文没有过期）。
 * 返回 boolean 而不是类型谓词：现在所有键都已并入字典，类型谓词会把「没有翻译」那一支收窄成 never。
 */
export function isImportKeyTranslated(key: ImportMessageKey): boolean {
  return (
    Object.prototype.hasOwnProperty.call(dictionaries.en, key) &&
    (dictionaries.en as Record<string, string>)[key] === IMPORT_MESSAGES[key]
  );
}

/** 按语言取文字；没有（未过期的）翻译时用英文源。 */
export function formatImportMessageIn(locale: Locale, key: ImportMessageKey, values: ImportMessageValues = {}): string {
  if (isImportKeyTranslated(key)) return translate(locale, key as ImportMessageKey & MessageKey, values);
  return IMPORT_MESSAGES[key].replace(/\{(\w+)\}/g, (token: string, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token,
  );
}

/** 英文（元数据、纯呈现函数、测试用）。 */
export function formatImportMessage(key: ImportMessageKey, values: ImportMessageValues = {}): string {
  return formatImportMessageIn('en', key, values);
}

/** 服务器组件用（英文）。 */
export const importText: ImportText = formatImportMessage;
