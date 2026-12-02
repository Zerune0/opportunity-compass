"use client";

import { useTranslation } from "@/components/rpg/translation";
import type { ImportText } from "./text";

/** Shares the site language without remounting the in-memory roster. */
export function useImportText(): ImportText {
  return useTranslation().t;
}
