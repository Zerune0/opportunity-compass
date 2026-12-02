"use client";

import Link from "next/link";
import { useTranslation } from "@/components/rpg/translation";

/** Connect 各页面之间的导航（客户端小组件：aria-label 也要跟着语言变）。 */
export function ConnectNav() {
  const { t, locale } = useTranslation();
  return (
    <nav aria-label={t("connect.layout.nav_label")} lang={locale} className="text-sm">
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        <li>
          <Link href="/connect" className="inline-flex min-h-11 items-center">
            {t("connect.layout.home")}
          </Link>
        </li>
        <li>
          <Link href="/connect/create" className="inline-flex min-h-11 items-center">
            {t("connect.name.quest_creator")}
          </Link>
        </li>
        <li>
          <Link href="/connect/talent" className="inline-flex min-h-11 items-center">
            {t("connect.name.talent_board")}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
