"use client";

/**
 * /connect/cloud/quests 的容器（客户端组件）：身份（../use-identity）、读数据、举报；界面全部在 ./quests-view。
 *
 * - 身份准备好之后（挂载之后、setTimeout 里）才读：fetchPublishedQuests；fetchMyReports + fetchDailyCounts（今天 =
 *   ../today 的 cloudToday()，只在 effect 和事件处理里取）。开关关着、没登录、没有账号时什么都不读（effect 在
 *   getSupabase 之前就返回）。
 * - 换了登录的人：整块按账号重新挂载（key），上一个人的数据和表单不会留在页面上。
 * - 举报：先用 ./present 的 reportProblem（理由、长度、rules 的 fileReportRefusal、每日上限）检查，不通过就不发请求；
 *   通过后 fileReport。成功：关掉表单，卡片上显示结果，重读「你的举报」和今天的计数；失败：表单留着，显示那个代码
 *   的一句（写的说法），error / bad_response 时也重读（不知道做没做成）。一次只做一件事（busy）。
 *   发之前和收到回答之后都看登录的人还是不是这个账号（../same-account）：换了人就不发、不显示。
 * - 焦点：打开表单 → 表单标题；取消 → 打开它的按钮；问题 → 问题那一行；结果 → 结果那一行；「Show more」→ 第一条新的；
 *   读失败后「Try again」→ 那一节的标题。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/auth/supabase";
import { fetchDailyCounts, fetchMyReports, fetchPublishedQuests, fileReport, type OwnReportRow, type PublishedQuestRow } from "@/lib/connect/cloud/client";
import type { ReportReason } from "@/lib/connect/cloud/rules";
import { cloudErrorKey } from "../errors";
import { cloudLine } from "../text";
import { cloudToday } from "../today";
import { useIdentity, type IdentityState } from "../use-identity";
import {
  detailsToSend,
  doneNotice,
  focusOn,
  headingId,
  loaded,
  LOADING,
  noticeId,
  openReportForm,
  PAGE_SIZE,
  reportButtonId,
  reportedTodayOf,
  reportFormId,
  reportProblem,
  showMore,
  type FocusRequest,
  type Loadable,
  type Notice,
  type ReportForm,
  type ReportTarget,
} from "./present";
import { QUEST_LIST_ID, questFocusId, QuestsView, type QuestsActions } from "./quests-view";
import { accountChanged } from "../same-account";
import { ownReportId, YOUR_REPORTS_ID } from "./ui";

export default function QuestsPage() {
  const { identity, retry } = useIdentity();
  const key = identity.kind === "ready" ? identity.identity.accountId : identity.kind;
  return <QuestsArea key={key} identity={identity} onRetry={retry} />;
}

function QuestsArea({ identity, onRetry }: { identity: IdentityState; onRetry: () => void }) {
  const accountId = identity.kind === "ready" ? identity.identity.accountId : null;
  const [quests, setQuests] = useState<Loadable<readonly PublishedQuestRow[]>>(LOADING);
  const [reports, setReports] = useState<Loadable<readonly OwnReportRow[]>>(LOADING);
  const [reportedToday, setReportedToday] = useState<number | null>(null);
  const [questsRequest, setQuestsRequest] = useState(0);
  const [reportsRequest, setReportsRequest] = useState(0);
  const [shownQuests, setShownQuests] = useState(PAGE_SIZE);
  const [shownReports, setShownReports] = useState(PAGE_SIZE);
  const [form, setForm] = useState<ReportForm | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  const busyRef = useRef(false);

  // 发布的任务：身份准备好之后、挂载之后读。
  useEffect(() => {
    if (accountId === null) return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      fetchPublishedQuests(sb).then(
        (r) => {
          if (alive) setQuests(loaded(r));
        },
        () => {
          if (alive) setQuests({ kind: "error", code: "error" });
        },
      );
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [accountId, questsRequest]);

  // 自己的举报和今天已经提交的举报数。
  useEffect(() => {
    if (accountId === null) return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      Promise.all([fetchMyReports(sb, accountId), fetchDailyCounts(sb, cloudToday())]).then(
        ([mine, counts]) => {
          if (!alive) return;
          setReports(loaded(mine));
          setReportedToday(reportedTodayOf(counts));
        },
        () => {
          if (alive) setReports({ kind: "error", code: "error" });
        },
      );
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [accountId, reportsRequest]);

  const moveFocus = useCallback((id: string) => setFocus((previous) => focusOn(id, previous)), []);
  /** 「Try again」：先显示正在读，焦点移到那一节的标题（按钮随即消失）。 */
  const reloadQuests = useCallback(() => {
    setQuests(LOADING);
    setQuestsRequest((n) => n + 1);
    moveFocus(headingId(QUEST_LIST_ID));
  }, [moveFocus]);
  const reloadReports = useCallback(() => {
    setReports(LOADING);
    setReportsRequest((n) => n + 1);
    moveFocus(headingId(YOUR_REPORTS_ID));
  }, [moveFocus]);
  /** 操作之后安静地重读（读到之前继续显示现在的列表）。 */
  const refreshReports = useCallback(() => setReportsRequest((n) => n + 1), []);

  const showMoreQuests = () => {
    const firstNew = quests.kind === "ready" ? questFocusId(quests.value, shownQuests) : null;
    setShownQuests(showMore);
    if (firstNew !== null) moveFocus(firstNew);
  };
  const showMoreReports = () => {
    const hasMore = reports.kind === "ready" && reports.value.length > shownReports;
    const firstNew = shownReports;
    setShownReports(showMore);
    if (hasMore) moveFocus(ownReportId(firstNew));
  };

  const open = (target: ReportTarget) => {
    if (busyRef.current) return;
    setForm(openReportForm(target));
    setNotice(null);
    moveFocus(`${reportFormId(target)}-heading`);
  };
  const cancel = () => {
    if (form === null || busyRef.current) return;
    const target = form.target;
    setForm(null);
    moveFocus(reportButtonId(target));
  };
  const chooseReason = (reason: ReportReason) => setForm((f) => (f === null ? f : { ...f, reason, problem: null }));
  const editDetails = (details: string) => setForm((f) => (f === null ? f : { ...f, details }));

  const submit = async () => {
    if (form === null || busyRef.current) return;
    // 发送之前的检查（没选理由时 reportProblem 一定不是 null）。
    const problem = reportProblem(form, reportedToday);
    if (problem !== null || form.reason === null) {
      setForm({ ...form, problem });
      moveFocus(`${reportFormId(form.target)}-problem`);
      return;
    }
    const sb = getSupabase();
    if (sb === null || accountId === null) return;
    const startedFor = accountId;
    busyRef.current = true;
    setBusy(true);
    const finish = () => {
      busyRef.current = false;
      setBusy(false);
    };
    // 换了登录的人：不发（这个表单是上一个人的）。
    if (await accountChanged(sb, startedFor)) {
      finish();
      return;
    }
    const result = await fileReport(sb, {
      targetKind: form.target.kind,
      targetId: form.target.id,
      reason: form.reason,
      details: detailsToSend(form.details),
    });
    finish();
    // 回答到的时候已经换了人：不显示（页面马上为新的人重新挂载）。
    if (await accountChanged(sb, startedFor)) return;
    if (result.ok) {
      setForm(null);
      setNotice(doneNotice(form.target.anchor, "connect.cloud.quests.report.sent"));
      moveFocus(noticeId(form.target.anchor));
      refreshReports();
      return;
    }
    setForm({ ...form, problem: cloudLine(cloudErrorKey(result.code, "write")) });
    moveFocus(`${reportFormId(form.target)}-problem`);
    // 不知道做没做成（或今天的计数变了）：重读自己的举报和今天的计数。
    if (result.code === "error" || result.code === "bad_response" || result.code === "daily_limit") refreshReports();
  };

  const actions: QuestsActions = {
    reloadQuests,
    reloadReports,
    showMoreQuests,
    showMoreReports,
    report: {
      open,
      reason: chooseReason,
      details: editDetails,
      cancel,
      submit: () => void submit(),
    },
  };

  return (
    <QuestsView
      identity={identity}
      onRetry={onRetry}
      data={{ quests, reports, reportedToday, shownQuests, shownReports, form, notice, busy, focus }}
      actions={actions}
    />
  );
}
