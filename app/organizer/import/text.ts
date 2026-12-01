/** Server-safe English formatter for metadata and pure presentation helpers.
 * Client components use ./use-import-text; visible server text uses the shared T component.
 * Parameters are substituted once and are never translated.
 */
import { translate } from '@/messages/catalog';
import type { ImportMessageKey, ImportMessageValues } from './messages.en';

export type { ImportMessageKey, ImportMessageValues } from './messages.en';

/** 取一句文字：键 + 参数 → 句子。 */
export type ImportText = (key: ImportMessageKey, values?: ImportMessageValues) => string;

export function formatImportMessage(key: ImportMessageKey, values: ImportMessageValues = {}): string {
  return translate('en', key, values);
}

/** 服务器组件用。 */
export const importText: ImportText = formatImportMessage;
