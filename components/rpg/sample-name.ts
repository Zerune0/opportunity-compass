import type { MessageKey, MessageValues } from "@/messages/catalog";

type Translate = (key: MessageKey, values?: MessageValues) => string;

/**
 * A sample student's display name in the current language: "Sample student Maya" becomes "示例学生 Maya" in Chinese.
 * The first name stays as written; any other display name (a student's own profile) is returned unchanged.
 */
export function sampleStudentName(displayName: string, t: Translate): string {
  const match = /^Sample student (\S.*)$/.exec(displayName);
  return match ? t("Sample student {name}", { name: match[1] }) : displayName;
}
