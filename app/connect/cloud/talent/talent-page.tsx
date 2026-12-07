"use client";

/**
 * /connect/cloud/talent 的容器（客户端组件）：身份（../use-identity）、读数据、邀请、举报、撤回邀请；
 * 界面全部在 ./talent-view。
 *
 * - 只有有效的发布者（activePublisher）、身份准备好之后（挂载之后、setTimeout 里）才读：fetchTalentCards、
 *   fetchSentInvitations、fetchMyQuests（标题和可以邀请到的任务）、fetchMyReports、fetchLimits、fetchDailyCounts
 *   （今天 = ../today 的 cloudToday()，只在 effect 和事件处理里取）。开关关着、没登录、没有账号时什么都不读
 *   （effect 在 getSupabase 之前就返回）。换了登录的人：整块按账号重新挂载（key）。
 * - 邀请、举报之前先用 ./present 的预先检查（rules 的 sendInvitationRefusal / fileReportRefusal），不通过就不发请求；
 *   检查要用的发出的邀请和今天的计数在检查之前重读（B7：过了 UTC 午夜、学生已经回应时不会按旧数据拒绝），读不到的
 *   当作不知道。数据库的回答为准。写之后安静地重读（被拒绝、不知道做没做成时也重读）。一次只做一件事（busy）。
 * - 每个写请求之前和收到回答之后都看浏览器里登录的人还是不是这个账号（../same-account，审核 R2-1，同学生页面）：
 *   换了人就不发、不显示。
 * - 焦点：打开表单 → 表单标题；取消 → 打开它的按钮；问题 → 表单里的问题行；结果 → 卡片的结果行；
 *   撤回的确认 → 确认框；「Show more」→ 第一条新的。
 */
import { useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/auth/supabase";
import {
  fetchDailyCounts,
  fetchLimits,
  fetchMyQuests,
  fetchMyReports,
  fetchSentInvitations,
  fetchTalentCards,
  fileReport,
  sendInvitation,
  withdrawInvitation,
  type ConnectSupabase,
} from "@/lib/connect/cloud/client";
import { accountChanged } from "../same-account";
import { cloudLine } from "../text";
import { cloudToday } from "../today";
import { useIdentity, type IdentityState } from "../use-identity";
import {
  cardButtonId,
  cardId,
  cardReports,
  cardStatusId,
  done,
  filterCards,
  focusOn,
  freshInviteFacts,
  initialTalentState,
  inviteRefusal,
  listOf,
  loadableOf,
  PAGE_SIZE,
  panelFieldId,
  panelId,
  panelStatusId,
  problem,
  refusalLine,
  reportDetailsOf,
  reportItemId,
  reportProblems,
  reportRefusal,
  sentConfirmId,
  sentItemId,
  sentWithdrawId,
  TALENT_IDS,
  writeProblemLine,
  type Loadable,
  type TalentActions,
  type TalentPageState,
} from "./present";
import { TalentView } from "./talent-view";

export default function TalentPage() {
  const { identity, retry } = useIdentity();
  const key = identity.kind === "ready" ? identity.identity.accountId : identity.kind;
  return <TalentArea key={key} identity={identity} onRetry={retry} />;
}

const reloading = <T,>(data: Loadable<T>): Loadable<T> => (data.status === "failed" ? { status: "loading" } : data);

function TalentArea({ identity, onRetry }: { identity: IdentityState; onRetry: () => void }) {
  const me = identity.kind === "ready" ? identity.identity : null;
  const accountId = me?.accountId ?? null;
  const active = me?.activePublisher === true;
  const [state, setState] = useState<TalentPageState>(() => initialTalentState(PAGE_SIZE));
  const [request, setRequest] = useState(0);
  const busyRef = useRef(false);

  // 卡片、发出的邀请、自己的任务、自己的举报、上限和今天的计数：有效的发布者、挂载之后读。
  useEffect(() => {
    if (accountId === null || !active) return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      const today = cloudToday();
      Promise.all([
        fetchTalentCards(sb),
        fetchSentInvitations(sb),
        fetchMyQuests(sb, accountId),
        fetchMyReports(sb, accountId),
        fetchLimits(sb),
        fetchDailyCounts(sb, today),
      ]).then(
        ([cards, sent, quests, reports, limits, counts]) => {
          if (!alive) return;
          const lists = { cards: listOf(cards), sent: listOf(sent), quests: listOf(quests) };
          setState((s) => ({
            ...s,
            today,
            cards: lists.cards.data,
            sent: lists.sent.data,
            quests: lists.quests.data,
            reports: loadableOf(reports),
            capped: { cards: lists.cards.capped, sent: lists.sent.capped, quests: lists.quests.capped },
            limits: limits.ok ? limits.value : null,
            counts: counts.ok ? counts.value : null,
          }));
        },
        () => {
          if (!alive) return;
          const failed = { status: "failed", code: "error" } as const;
          setState((s) => ({ ...s, today, cards: failed, sent: failed, quests: failed, reports: failed }));
        },
      );
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [accountId, active, request]);

  /** 安静地重读（列表在读到之前保持不变）。 */
  const reload = () => setRequest((n) => n + 1);

  /** 改状态并把焦点移到 target。 */
  const update = (change: (s: TalentPageState) => Partial<TalentPageState>, target?: string) =>
    setState((s) => ({ ...s, ...change(s), ...(target === undefined ? {} : { focus: focusOn(s.focus, target) }) }));

  /**
   * 一个写操作：一次只做一件；拿不到 Supabase（不应出现）或意外出错时，说「不知道做没做成」。
   * switched()：浏览器里登录的还是不是这个页面的账号（../same-account，审核 R2-1）。每个写请求之前、收到回答之后都问：
   * 换了人就停下——不用新的人的身份发上一个人的邀请或举报，回答也不显示（页面马上为新的人重新挂载）。
   */
  const run = (work: (sb: ConnectSupabase, switched: () => Promise<boolean>) => Promise<void>, onFail: () => void) => {
    if (busyRef.current || accountId === null) return;
    const startedFor = accountId;
    const sb = getSupabase();
    if (sb === null) {
      onFail();
      return;
    }
    busyRef.current = true;
    update(() => ({ busy: true }));
    work(sb, () => accountChanged(sb, startedFor))
      .catch(() => {
        onFail();
        reload();
      })
      .finally(() => {
        busyRef.current = false;
        update(() => ({ busy: false }));
      });
  };

  const panelFail = (handle: string) => () =>
    update(() => ({ panelNotice: problem(writeProblemLine("error")) }), panelStatusId(handle));

  const actions: TalentActions = {
    retryData: () => {
      update((s) => ({ cards: reloading(s.cards), sent: reloading(s.sent), quests: reloading(s.quests), reports: reloading(s.reports) }));
      reload();
    },
    setTag: (tag) => update(() => ({ tag, shownCards: PAGE_SIZE, panel: null, panelNotice: null })),
    showMoreCards: () => {
      const cards = state.cards.status === "ready" ? filterCards(state.cards.value, state.tag) : [];
      const next = cards[state.shownCards];
      update((s) => ({ shownCards: s.shownCards + PAGE_SIZE }), next === undefined ? undefined : cardId(next.share_handle));
    },
    showMoreSent: () => {
      const next = state.sent.status === "ready" ? state.sent.value[state.shownSent] : undefined;
      update((s) => ({ shownSent: s.shownSent + PAGE_SIZE }), next === undefined ? undefined : sentItemId(next.id));
    },
    showMoreReports: () => {
      const next = state.reports.status === "ready" ? cardReports(state.reports.value)[state.shownReports] : undefined;
      update((s) => ({ shownReports: s.shownReports + PAGE_SIZE }), next === undefined ? undefined : reportItemId(next.id));
    },

    // ── 卡片下面的表单 ──
    openInvite: (handle) =>
      update(() => ({ panel: { handle, kind: "invite" }, inviteQuest: "", panelNotice: null, cardNotice: null }), `${panelId(handle)}-heading`),
    openReport: (handle) =>
      update(
        () => ({ panel: { handle, kind: "report" }, report: { reason: "", details: "" }, reportProblems: [], panelNotice: null, cardNotice: null }),
        `${panelId(handle)}-heading`,
      ),
    closePanel: () => {
      const panel = state.panel;
      update(() => ({ panel: null, panelNotice: null }), panel === null ? undefined : cardButtonId(panel.handle, panel.kind));
    },
    chooseQuest: (questId) => update(() => ({ inviteQuest: questId, panelNotice: null })),
    sendInvite: () => {
      const panel = state.panel;
      if (panel === null || panel.kind !== "invite") return;
      const handle = panel.handle;
      const questId = state.inviteQuest;
      if (questId === "") {
        update(() => ({ panelNotice: problem(cloudLine("connect.cloud.talent.invite.choose_first")) }), panelFieldId(handle, "quest"));
        return;
      }
      const quests = state.quests.status === "ready" ? state.quests.value : [];
      const quest = quests.find((q) => q.id === questId) ?? null;
      run(async (sb, switched) => {
        // B7：检查要用的发出的邀请和今天的计数先重读（读不到的当作不知道，交给数据库判断）。
        const today = cloudToday();
        const [sentNow, countsNow] = await Promise.all([fetchSentInvitations(sb), fetchDailyCounts(sb, today)]);
        const fresh = freshInviteFacts(sentNow, countsNow);
        const sentList = listOf(sentNow);
        update((s) => ({
          today,
          counts: fresh.counts,
          ...(sentNow.ok ? { sent: sentList.data, capped: { ...s.capped, sent: sentList.capped } } : {}),
        }));
        const refusal = inviteRefusal({ publisherStatus: me?.publisher?.status ?? null, quest, today, handle, sent: fresh.sent, counts: fresh.counts });
        if (refusal !== null) {
          update(() => ({ panelNotice: problem(refusalLine(refusal)) }), panelStatusId(handle));
          return;
        }
        if (await switched()) return;
        const r = await sendInvitation(sb, handle, questId);
        if (await switched()) return;
        if (r.ok) {
          update(
            () => ({ panel: null, panelNotice: null, cardNotice: { handle, notice: done(cloudLine("connect.cloud.talent.invite.sent")) } }),
            cardStatusId(handle),
          );
        } else {
          update(() => ({ panelNotice: problem(writeProblemLine(r.code)) }), panelStatusId(handle));
        }
        reload();
      }, panelFail(handle));
    },
    reportReason: (reason) =>
      update((s) => ({ report: { ...s.report, reason }, reportProblems: s.reportProblems.filter((p) => p.field !== "reason") })),
    reportDetails: (details) =>
      update((s) => ({ report: { ...s.report, details }, reportProblems: s.reportProblems.filter((p) => p.field !== "details") })),
    sendReport: () => {
      const panel = state.panel;
      if (panel === null || panel.kind !== "report") return;
      const handle = panel.handle;
      const form = state.report;
      const problems = reportProblems(form);
      if (problems.length > 0) {
        update(
          () => ({ reportProblems: problems, panelNotice: problem(cloudLine("connect.cloud.talent.report.check_fields")) }),
          panelStatusId(handle),
        );
        return;
      }
      if (form.reason === "") return;
      const reason = form.reason;
      run(async (sb, switched) => {
        // B7：今天的计数先重读（读不到时当作不知道，交给数据库判断）。
        const today = cloudToday();
        const countsNow = await fetchDailyCounts(sb, today);
        const counts = countsNow.ok ? countsNow.value : null;
        update(() => ({ today, counts }));
        const refusal = reportRefusal(form, counts);
        if (refusal !== null) {
          update(() => ({ panelNotice: problem(refusalLine(refusal)) }), panelStatusId(handle));
          return;
        }
        if (await switched()) return;
        const r = await fileReport(sb, { targetKind: "talent_card", targetId: handle, reason, details: reportDetailsOf(form.details) });
        if (await switched()) return;
        if (r.ok) {
          update(
            () => ({ panel: null, panelNotice: null, cardNotice: { handle, notice: done(cloudLine("connect.cloud.talent.report.sent")) } }),
            cardStatusId(handle),
          );
        } else {
          update(() => ({ panelNotice: problem(writeProblemLine(r.code)) }), panelStatusId(handle));
        }
        reload();
      }, panelFail(handle));
    },

    // ── 发出的邀请 ──
    askWithdraw: (invitationId) => update(() => ({ confirmWithdraw: invitationId, sentNotice: null }), sentConfirmId(invitationId)),
    cancelWithdraw: () => {
      const id = state.confirmWithdraw;
      update(() => ({ confirmWithdraw: null }), id === null ? undefined : sentWithdrawId(id));
    },
    confirmWithdraw: () => {
      const id = state.confirmWithdraw;
      if (id === null) return;
      run(
        async (sb, switched) => {
          if (await switched()) return;
          const r = await withdrawInvitation(sb, id);
          if (await switched()) return;
          update(
            () => ({
              confirmWithdraw: null,
              sentNotice: r.ok ? done(cloudLine("connect.cloud.talent.sent.withdrawn")) : problem(writeProblemLine(r.code)),
            }),
            TALENT_IDS.sentStatus,
          );
          reload();
        },
        () => update(() => ({ confirmWithdraw: null, sentNotice: problem(writeProblemLine("error")) }), TALENT_IDS.sentStatus),
      );
    },
  };

  return <TalentView identity={identity} onRetry={onRetry} state={state} actions={actions} />;
}
