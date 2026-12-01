/**
 * 两份报告（导入的名单）读本机保存的名单：lib/store 的 loadOrganizerImport()（浏览器存储只经 lib/store）。
 * - 挂载之后才读（setTimeout，与 ../student-bridge.tsx、app/data/YourData.tsx 相同的做法），服务器渲染与首次客户端渲染
 *   都是 checking；同时取今天的日期（评估日期，由页面传给 lib，lib 不读时钟）。
 * - 别的标签页改了存储（storage）或页面从往返缓存恢复（pageshow）时重读；内容没变时保留原来的对象（结果不用重算）。
 * 只给客户端组件用。
 */
import { useEffect, useState } from "react";
import { loadOrganizerImport } from "@/lib/store";
import type { OrganizerImportRecord } from "@/lib/types";
import { localToday } from "../today";

export type SavedListState =
  | { status: "checking" }
  | { status: "none"; today: string }
  | { status: "saved"; record: OrganizerImportRecord; today: string };

const sameRecord = (a: OrganizerImportRecord, b: OrganizerImportRecord): boolean =>
  a.imported_on === b.imported_on && a.rows.length === b.rows.length && JSON.stringify(a.rows) === JSON.stringify(b.rows);

/** 下一个状态；与上一个相同时返回上一个（同一个对象）。 */
export function nextSavedState(prev: SavedListState, record: OrganizerImportRecord | null, today: string): SavedListState {
  if (record === null) return prev.status === "none" && prev.today === today ? prev : { status: "none", today };
  if (prev.status === "saved" && prev.today === today && sameRecord(prev.record, record)) return prev;
  return { status: "saved", record, today };
}

export function useSavedList(): SavedListState {
  const [state, setState] = useState<SavedListState>({ status: "checking" });
  useEffect(() => {
    const read = () => {
      const record = loadOrganizerImport();
      const today = localToday();
      setState((prev) => nextSavedState(prev, record, today));
    };
    const initialRead = window.setTimeout(read);
    window.addEventListener("storage", read);
    window.addEventListener("pageshow", read);
    return () => {
      window.clearTimeout(initialRead);
      window.removeEventListener("storage", read);
      window.removeEventListener("pageshow", read);
    };
  }, []);
  return state;
}
