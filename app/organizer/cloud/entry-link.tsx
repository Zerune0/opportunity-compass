/**
 * 导入页上去主办方云端页（/organizer/cloud）的链接：只在网站配置了云端（cloudConfigured()，构建时就定了，服务器与浏览器
 * 一样）时出现，没配置时什么都不渲染。文字经 ../import/use-import-text，所以只给客户端组件用（../import/import-page）；
 * 本文件不加 use client。导入页整页标站点语言：这一句还没翻译时链接自己标 lang="en"（与 ../import/import-t 相同的规则）。
 */
import Link from "next/link";
import { useTranslation } from "@/components/rpg/translation";
import { cloudConfigured } from "@/lib/auth/cloud-config";
import { isImportKeyTranslated } from "../import/text";
import { useImportText } from "../import/use-import-text";

export const CLOUD_PATH = "/organizer/cloud";
const KEY = "import.cloud.entry.link";

export function CloudEntryLink() {
  const { locale } = useTranslation();
  const t = useImportText();
  if (!cloudConfigured()) return null;
  return (
    <p className="text-sm">
      <Link href={CLOUD_PATH} lang={locale === "en" || isImportKeyTranslated(KEY) ? undefined : "en"} className="inline-flex min-h-11 items-center underline">
        {t(KEY)}
      </Link>
    </p>
  );
}
