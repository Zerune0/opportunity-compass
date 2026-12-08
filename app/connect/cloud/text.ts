/**
 * Connect 云端页面（/connect/cloud/*）取文字的服务器端安全入口。机制照抄 app/organizer/import/text.ts，目录是自己的
 * （./messages 的 CONNECT_CLOUD_MESSAGES），不 import 主办方的目录。
 *
 * - 一个键只有在「messages/en.json 里有它，而且那里的英文和这里的英文源一字不差」时才用字典的翻译（isCloudKeyTranslated）。
 *   其余情况——新键还没并入字典，或者英文源改过、译文已经过期——一律显示这里的英文源，三种语言都一样，并标 lang="en"。
 *   所以新加或改写一句文案不需要动 messages/；等字典跟上之后，这个键自动换成翻译。
 * - 客户端组件用 ./use-cloud-text 的 useCloudText()（跟随站点语言）和 useCloudLang()（给属性文字所在的元素标 lang）；
 *   要跟随语言的一小段文字用 ./cloud-t 的 <CloudT id=… />；元数据和纯呈现函数用 cloudText / formatCloudMessage（英文）。
 * - 参数只替换一次 `{name}`：值里的 `{…}` 不会再被当成占位符；没有给值的占位符原样保留；数字用 String() 转成文字。
 * - 用户打的字（发布者名称、任务标题）嵌进句子时先经 isolate 包上 U+2068 … U+2069（FSI … PDI），从右往左的文字
 *   不会把周围的词和数字的顺序打乱（同 app/organizer/cloud/present.ts）。
 */
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { CONNECT_CLOUD_MESSAGES, type CloudMessageKey, type CloudMessageValues } from './messages';

export type { CloudMessageKey, CloudMessageValues } from './messages';

/** 取文字的函数：key 必须是目录里的键。 */
export type CloudText = (key: CloudMessageKey, values?: CloudMessageValues) => string;

/** 一句要显示的话：键与参数（纯呈现函数返回它，界面再按语言取文字）。 */
export interface CloudLine {
  key: CloudMessageKey;
  values: CloudMessageValues;
}

export const cloudLine = (key: CloudMessageKey, values: CloudMessageValues = {}): CloudLine => ({ key, values });

/**
 * 字典里有这个键，且字典的英文与英文源一致（译文没有过期）。
 * 返回 boolean 而不是类型谓词：现在没有一个键在字典里，类型谓词会把「已翻译」那一支收窄成 never。
 */
export function isCloudKeyTranslated(key: CloudMessageKey): boolean {
  return (
    Object.prototype.hasOwnProperty.call(dictionaries.en, key) &&
    (dictionaries.en as Record<string, string>)[key] === CONNECT_CLOUD_MESSAGES[key]
  );
}

/** 这个键在这种语言下显示的文字是什么语言：已翻译的是站点语言，其余是英文源。 */
export function cloudKeyLang(locale: Locale, key: CloudMessageKey): Locale {
  return isCloudKeyTranslated(key) ? locale : 'en';
}

/** 按语言取文字；没有（未过期的）翻译时用英文源。 */
export function formatCloudMessageIn(locale: Locale, key: CloudMessageKey, values: CloudMessageValues = {}): string {
  if (isCloudKeyTranslated(key)) return translate(locale, key as CloudMessageKey & MessageKey, values);
  return CONNECT_CLOUD_MESSAGES[key].replace(/\{(\w+)\}/g, (token: string, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token,
  );
}

/** 英文（元数据、纯呈现函数、测试用）。 */
export function formatCloudMessage(key: CloudMessageKey, values: CloudMessageValues = {}): string {
  return formatCloudMessageIn('en', key, values);
}

/** 服务器组件用（英文）。 */
export const cloudText: CloudText = formatCloudMessage;

/** 一句话的文字。 */
export const sayLine = (t: CloudText, line: CloudLine): string => t(line.key, line.values);

const FSI = '⁨';
const PDI = '⁩';

/** 用户打的字嵌进句子或属性时用：前后加 FSI / PDI，方向由它自己决定，不影响周围。只用于显示，发出去的是原样的字。 */
export const isolate = (text: string): string => `${FSI}${text}${PDI}`;
