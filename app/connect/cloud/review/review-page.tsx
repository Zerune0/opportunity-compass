"use client";

/**
 * /connect/cloud/review 的容器（客户端组件）：身份（../use-identity）、读数据、审核的决定；界面全部在 ./review-view。
 *
 * - 只有审核人（identity.reviewer）才读，别人这个页面用不了（shell 挡住），也不发任何请求。开关关着、没登录、
 *   没有账号时同样什么都不读（每个读数据的 effect 在 getSupabase 之前就返回）。
 * - 挂载之后（setTimeout 里）读五样：三种状态的发布者、审核中与已发布的任务（同时取今天 = ../today 的 cloudToday()）、
 *   未处理的举报、锁定的卡片（从审核记录推出）、最近的审核记录。换了登录的人：整块按账号重新挂载（key）。
 *   列表一页一页读到上限；读不懂的行不让列表读不了，页面说有几条读不了（B1、B5）。
 * - 发布者和锁定的卡片第一次读到时给一个号（./present 的 RowKeys），DOM id 用它（B10）。
 * - 举报的证据（fetchReportSnapshot）和「Now」（按 id 读那一个发布者、任务或卡片：fetchReviewPublisher /
 *   fetchReviewQuest / fetchReviewCard，B5）在点「Look at the evidence」时读；不再重读整个列表。
 * - 解锁时数据库说 not_found（卡片不存在了，B8）：记进 gone，那张卡片这一页开着时不再显示。
 * - 决定（决定 10）：打开面板时先重读这一行（第 25 条：除了 verify，数据库不看看到的那一版），重读完才能确认；
 *   举报的决定重读举报和它的证据（「Now」变了也算变了，B9）；确认举报的决定时发送之前再重读一次（数据库不看
 *   「看到的那一版」，维持会做什么却取决于「Now」）：变了 → 说「变了」，这一次不发送。
 *   这一行不在了 / 状态变了 → 关掉面板，在那一节说一句；变了 → 面板里说一句，焦点移过去。确认之前用 ./present 的
 *   decisionRefusal（rules 的 reviewPublisherRefusal / reviewQuestRefusal：原因必须选、批准时截止日期没过；举报和解锁的
 *   说明必须写）：不能做 → 什么都不发；截止日期已过的任务连批准的面板都不打开（decisionBlocked）；数据库说 stale →
 *   再重读、再显示、说一句；own_record / not_found / bad_transition / deadline_passed → 关掉面板、说一句、重读；
 *   其余问题留在面板里（原因、说明的问题在改了那个控件之后不再显示）。
 *   今天（cloudToday）在读任务、打开决定、重读任务和发送之前各取一次：页面过了 UTC 午夜还开着时，批准照样按今天判断。
 *   做成了 → 那一节说一句，重读全部。一次只做一件写的事（busy）。看到的那一版原样取自重读到的字符串。
 *   举报的「Now」还在读时不能打开维持 / 驳回（审核 R2-6）；举报的版本只含会改变维持结果的东西（审核 R2-7）。
 *   发送之前和收到回答之后都看浏览器里登录的人还是不是这位审核人（../same-account，审核 R2-1）：换了人就不发、不显示。
 * - 焦点：打开面板 → 面板的问题；取消 → 打开它的按钮；问题 → 问题那一行；结果 → 那一节的通知；
 *   「Show more」→ 第一条新的；打开证据 → 证据那一块；收起证据 → 打开它的按钮。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/auth/supabase";
import {
  fetchLockedHandles,
  fetchOpenReports,
  fetchPublishersForReview,
  fetchQuestsForReview,
  fetchReportSnapshot,
  fetchReviewCard,
  fetchReviewLog,
  fetchReviewPublisher,
  fetchReviewQuest,
  handleReport,
  reviewPublisher,
  reviewQuest,
  unlockTalent,
  type ConnectClientError,
  type ConnectResult,
  type ConnectSupabase,
  type LockedHandle,
  type ReviewLogRow,
  type ReviewReportRow,
} from "@/lib/connect/cloud/client";
import { cloudErrorKey } from "../errors";
import { accountChanged } from "../same-account";
import { cloudLine, type CloudLine } from "../text";
import { cloudToday } from "../today";
import { useIdentity, type IdentityState } from "../use-identity";
import {
  cardGone,
  cardKeys,
  closesDecision,
  currentRow,
  decisionButtonId,
  decisionChangedId,
  decisionName,
  decisionProblemId,
  decisionBlocked,
  decisionBlockedId,
  decisionQuestionId,
  decisionRefusal,
  doneLine,
  evidenceButtonId,
  evidenceId,
  firstNewItemId,
  focusOn,
  listLoaded,
  loaded,
  LOADING,
  LOG_LIMIT,
  logLoaded,
  LOOKUP_START,
  NO_ROW_KEYS,
  noticeId,
  noteToSend,
  nowIds,
  nowOf,
  openDecision,
  problemField,
  publisherKeys,
  publisherListsOf,
  questAnchor,
  questListsOf,
  recheckOutcome,
  refusalLine,
  reportAnchor,
  reportNowLoading,
  sectionOf,
  SHOWN_START,
  showMore as showMoreOf,
  PAGE_SIZE,
  publisherReasonToSend,
  questReasonToSend,
  valueOf,
  withoutGone,
  type DecisionState,
  type DecisionTarget,
  type Evidence,
  type FocusRequest,
  type Loadable,
  type Lookup,
  type LookupStatus,
  type Notice,
  type NowRows,
  type PublisherLists,
  type QuestLists,
  type ReloadArea,
  type ReviewActions,
  type ReviewLists,
  type ReviewSection,
  type RowKeys,
} from "./present";
import { ReviewView } from "./review-view";

export default function ReviewPage() {
  const { identity, retry } = useIdentity();
  const key = identity.kind === "ready" ? identity.identity.accountId : identity.kind;
  return <ReviewArea key={key} identity={identity} onRetry={retry} />;
}

// ───────────────────────────── 读 ─────────────────────────────

/** 读失败时（client 不会抛出；万一抛出）当作网络错误。 */
const failed = <T,>(): Loadable<T> => ({ kind: "error", code: "error" });

async function readPublishers(sb: ConnectSupabase): Promise<Loadable<PublisherLists>> {
  const [u, v, s] = await Promise.all([
    fetchPublishersForReview(sb, "unverified"),
    fetchPublishersForReview(sb, "verified"),
    fetchPublishersForReview(sb, "suspended"),
  ]);
  return publisherListsOf(u, v, s);
}

async function readQuests(sb: ConnectSupabase): Promise<Loadable<QuestLists>> {
  const [inReview, published] = await Promise.all([fetchQuestsForReview(sb, "in_review"), fetchQuestsForReview(sb, "published")]);
  return questListsOf(inReview, published);
}

const readReports = async (sb: ConnectSupabase): Promise<Loadable<readonly ReviewReportRow[]>> => listLoaded(await fetchOpenReports(sb));
const readLocked = async (sb: ConnectSupabase): Promise<Loadable<readonly LockedHandle[]>> => listLoaded(await fetchLockedHandles(sb));
const readLog = async (sb: ConnectSupabase): Promise<Loadable<readonly ReviewLogRow[]>> =>
  logLoaded(await fetchReviewLog(sb, { targetKind: null, targetId: null, limit: LOG_LIMIT }));

/** 不用读的那一行。 */
const NOTHING: Promise<ConnectResult<null>> = Promise.resolve({ ok: true, value: null });

/** 「Now」：按 id 读被举报的发布者、任务、卡片（B5：不在可能只读了一部分的列表里找）。 */
async function readNow(sb: ConnectSupabase, report: ReviewReportRow): Promise<Loadable<NowRows>> {
  const ids = nowIds(report);
  const [publisher, quest, card] = await Promise.all([
    ids.publisherId === null ? NOTHING : fetchReviewPublisher(sb, ids.publisherId),
    ids.questId === null ? NOTHING : fetchReviewQuest(sb, ids.questId),
    ids.shareHandle === null ? NOTHING : fetchReviewCard(sb, ids.shareHandle),
  ]);
  return nowOf(publisher, quest, card);
}

/** 一条举报的证据：举报时存下的内容和「Now」。 */
async function readEvidence(sb: ConnectSupabase, report: ReviewReportRow): Promise<Evidence> {
  const [snapshot, now] = await Promise.all([fetchReportSnapshot(sb, report.id), readNow(sb, report)]);
  return { reportId: report.id, snapshot: loaded(snapshot), now };
}

/** 读证据万一抛出：两样都当作网络错误。 */
const evidenceFailed = (reportId: string): Evidence => ({ reportId, snapshot: failed(), now: failed() });

/** 身份准备好之后、挂载之后（setTimeout 里）读一样东西；离开或重读时丢掉晚到的结果。 */
function useLoad(accountId: string | null, request: number, load: (sb: ConnectSupabase, alive: () => boolean) => void): void {
  useEffect(() => {
    if (accountId === null) return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      load(sb, () => alive);
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [accountId, request, load]);
}

/** 读到之后（还在这一次读取里时）交给 set；读的函数万一抛出，当作网络错误。 */
function deliver<T>(read: Promise<Loadable<T>>, alive: () => boolean, set: (value: Loadable<T>) => void): void {
  read.then(
    (value) => {
      if (alive()) set(value);
    },
    () => {
      if (alive()) set(failed<T>());
    },
  );
}

const firstError = (...results: (Loadable<unknown> | null)[]): ConnectClientError | null => {
  for (const r of results) if (r !== null && r.kind === "error") return r.code;
  return null;
};

// ───────────────────────────── 页面 ─────────────────────────────

function ReviewArea({ identity, onRetry }: { identity: IdentityState; onRetry: () => void }) {
  const me = identity.kind === "ready" ? identity.identity : null;
  // 只有审核人才读（别人用不了这个页面）。
  const accountId = me !== null && me.reviewer === true ? me.accountId : null;

  const [today, setToday] = useState<string | null>(null);
  const [publishers, setPublishers] = useState<Loadable<PublisherLists>>(LOADING);
  const [quests, setQuests] = useState<Loadable<QuestLists>>(LOADING);
  const [reports, setReports] = useState<Loadable<readonly ReviewReportRow[]>>(LOADING);
  const [locked, setLocked] = useState<Loadable<readonly LockedHandle[]>>(LOADING);
  const [log, setLog] = useState<Loadable<readonly ReviewLogRow[]>>(LOADING);
  const [publishersRequest, setPublishersRequest] = useState(0);
  const [questsRequest, setQuestsRequest] = useState(0);
  const [reportsRequest, setReportsRequest] = useState(0);
  const [lockedRequest, setLockedRequest] = useState(0);
  const [logRequest, setLogRequest] = useState(0);
  const [keys, setKeys] = useState<RowKeys>(NO_ROW_KEYS);
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [lookup, setLookup] = useState<Lookup>(LOOKUP_START);
  const [shown, setShown] = useState<Readonly<Record<ReviewSection, number>>>(SHOWN_START);
  const [decision, setDecision] = useState<DecisionState | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  const busyRef = useRef(false);
  // 打开的决定的最新一版（异步的重读、确认读它；只在事件处理里改，和 decision 一起改）。
  const decisionRef = useRef<DecisionState | null>(null);

  /** 读到的发布者 / 锁定的卡片交给页面，同时给第一次见到的行一个号（B10）。 */
  const takePublishers = useCallback((p: Loadable<PublisherLists>) => {
    setPublishers(p);
    if (p.kind === "ready") setKeys((k) => publisherKeys(k, p.value));
  }, []);
  const takeLocked = useCallback((l: Loadable<readonly LockedHandle[]>) => {
    setLocked(l);
    if (l.kind === "ready") setKeys((k) => cardKeys(k, l.value));
  }, []);

  const loadPublishers = useCallback((sb: ConnectSupabase, alive: () => boolean) => deliver(readPublishers(sb), alive, takePublishers), [takePublishers]);
  const loadQuests = useCallback((sb: ConnectSupabase, alive: () => boolean) => {
    setToday(cloudToday());
    deliver(readQuests(sb), alive, setQuests);
  }, []);
  const loadReports = useCallback((sb: ConnectSupabase, alive: () => boolean) => deliver(readReports(sb), alive, setReports), []);
  const loadLocked = useCallback((sb: ConnectSupabase, alive: () => boolean) => deliver(readLocked(sb), alive, takeLocked), [takeLocked]);
  const loadLog = useCallback((sb: ConnectSupabase, alive: () => boolean) => deliver(readLog(sb), alive, setLog), []);
  useLoad(accountId, publishersRequest, loadPublishers);
  useLoad(accountId, questsRequest, loadQuests);
  useLoad(accountId, reportsRequest, loadReports);
  useLoad(accountId, lockedRequest, loadLocked);
  useLoad(accountId, logRequest, loadLog);

  // 解锁时发现已经不存在的卡片不再显示（B8）。
  const lockedShown = withoutGone(locked, gone);
  const lists: ReviewLists = {
    publishers: valueOf(publishers),
    quests: valueOf(quests),
    reports: valueOf(reports),
    locked: valueOf(lockedShown),
    lookup,
    keys,
    evidence,
  };

  const moveFocus = useCallback((id: string) => setFocus((previous) => focusOn(id, previous)), []);
  const putDecision = (next: DecisionState | null) => {
    decisionRef.current = next;
    setDecision(next);
  };

  const bump = (area: ReloadArea) => {
    const set = { publishers: setPublishersRequest, quests: setQuestsRequest, reports: setReportsRequest, locked: setLockedRequest, log: setLogRequest }[area];
    set((n) => n + 1);
  };
  /** 「Try again」：这一样回到读中再读。 */
  const reload = (area: ReloadArea) => {
    const set = { publishers: setPublishers, quests: setQuests, reports: setReports, locked: setLocked, log: setLog }[area] as (v: Loadable<never>) => void;
    set(LOADING);
    bump(area);
  };
  /** 做了决定之后安静地重读全部（读到之前继续显示现在的）。 */
  const refreshAll = () => (["publishers", "quests", "reports", "locked", "log"] as const).forEach(bump);

  /** 关掉面板，在那一节说一句（问题），焦点移过去。 */
  const closeWith = (d: DecisionState, line: CloudLine) => {
    putDecision(null);
    const section = sectionOf(d.target);
    setNotice({ section, tone: "problem", line });
    moveFocus(noticeId(section));
  };

  /**
   * 重读这个决定要看的那一样（举报还有它的证据），然后按 recheckOutcome 打开、更新或关掉面板。
   * 返回面板现在的样子（关掉了、或换成了别的决定时为 null）。
   */
  const recheck = async (d: DecisionState, stale: boolean): Promise<DecisionState | null> => {
    const sb = getSupabase();
    if (sb === null) return null;
    const target = d.target;
    let fresh: ReviewLists = lists;
    let problem: ConnectClientError | null = null;
    if (target.kind === "publisher") {
      const p = await readPublishers(sb).catch(failed<PublisherLists>);
      takePublishers(p);
      fresh = { ...fresh, publishers: valueOf(p) };
      problem = firstError(p);
    } else if (target.kind === "quest") {
      // 今天也重新取（connect_0004：批准看截止日期；页面可能是昨天打开的）。
      setToday(cloudToday());
      const q = await readQuests(sb).catch(failed<QuestLists>);
      setQuests(q);
      fresh = { ...fresh, quests: valueOf(q) };
      problem = firstError(q);
    } else if (target.kind === "report") {
      // 举报和它的证据（「Now」）一起重读：任务、发布者、卡片变了也算变了（B9）。
      const r = await readReports(sb).catch(failed<readonly ReviewReportRow[]>);
      setReports(r);
      const row = valueOf(r)?.find((x) => x.id === target.id);
      const e = row === undefined ? null : await readEvidence(sb, row).catch(() => evidenceFailed(row.id));
      if (e !== null) setEvidence((prev) => (prev !== null && prev.reportId === e.reportId ? e : prev));
      fresh = { ...fresh, reports: valueOf(r), evidence: e ?? fresh.evidence };
      problem = firstError(r, e?.now ?? null);
    } else {
      const l = await readLocked(sb).catch(failed<readonly LockedHandle[]>);
      takeLocked(l);
      fresh = { ...fresh, locked: valueOf(withoutGone(l, gone)) };
      problem = firstError(l);
    }
    // 这期间面板被关掉、或换成了别的决定：不再管它。
    const current = decisionRef.current;
    if (current === null || current.target !== target) return null;
    if (problem !== null) {
      closeWith(current, cloudLine(cloudErrorKey(problem)));
      return null;
    }
    const outcome = recheckOutcome(current, fresh, stale);
    if (outcome.kind === "gone") {
      closeWith(current, outcome.line);
      return null;
    }
    putDecision(outcome.state);
    if (outcome.state.changed) moveFocus(decisionChangedId(outcome.state.anchor));
    return outcome.state;
  };

  const ask = (target: DecisionTarget) => {
    if (busyRef.current || me === null) return;
    // R2-6：这条举报的「Now」还在读：还不能打开维持 / 驳回（按钮是灰的，旁边说为什么）。
    if (target.kind === "report" && reportNowLoading(lists.evidence, target.id)) return;
    // connect_0004：截止日期已过的任务不能批准（按钮是灰的，旁边说为什么）。今天在这里重新取：页面可能是昨天打开的，
    // 过了 UTC 午夜，按钮在这次重新显示之后才变灰；焦点移到为什么那一句。
    const day = cloudToday();
    setToday(day);
    if (decisionBlocked(target, lists, day)) {
      if (target.kind === "quest") moveFocus(decisionBlockedId(questAnchor(target.id)));
      return;
    }
    const now = currentRow(target, lists);
    if (now === null) return;
    const d = openDecision(target, now);
    putDecision(d);
    setNotice(null);
    moveFocus(decisionQuestionId(now.anchor));
    void recheck(d, false);
  };

  const cancel = () => {
    const d = decisionRef.current;
    if (d === null || busyRef.current) return;
    putDecision(null);
    moveFocus(decisionButtonId(d.anchor, decisionName(d.target)));
  };

  // 改了说明或原因：关于它的那一句问题不再显示（别的问题留着）。
  const note = (text: string) => {
    const d = decisionRef.current;
    if (d !== null) putDecision({ ...d, note: text, problem: problemField(d.problem) === "note" ? null : d.problem });
  };

  const reason = (value: string) => {
    const d = decisionRef.current;
    if (d !== null) putDecision({ ...d, reason: value, problem: problemField(d.problem) === "reason" ? null : d.problem });
  };

  const send = (sb: ConnectSupabase, d: DecisionState): Promise<ConnectResult<null>> => {
    const target = d.target;
    switch (target.kind) {
      case "publisher":
        return reviewPublisher(sb, {
          accountId: target.id,
          decision: target.decision,
          reason: publisherReasonToSend(target.decision, d.reason),
          note: noteToSend(d.note),
          seenUpdatedAt: d.seen,
        });
      case "quest":
        return reviewQuest(sb, {
          questId: target.id,
          decision: target.decision,
          reason: questReasonToSend(target.decision, d.reason),
          note: noteToSend(d.note),
          seenSubmittedAt: d.seen,
        });
      case "report":
        return handleReport(sb, { reportId: target.id, decision: target.decision, note: d.note });
      case "unlock":
        return unlockTalent(sb, target.id, d.note);
    }
  };

  /** 问题留在面板里（焦点移到问题那一行）。 */
  const problemInPanel = (d: DecisionState, line: CloudLine) => {
    const latest = decisionRef.current;
    const base = latest !== null && latest.target === d.target ? latest : d;
    putDecision({ ...base, problem: line });
    moveFocus(decisionProblemId(base.anchor));
  };

  const decide = async () => {
    const opened = decisionRef.current;
    if (opened === null || opened.phase !== "ready" || busyRef.current || me === null) return;
    let d = opened;
    // 今天在发送之前重新取（connect_0004：批准看截止日期）。
    const day = cloudToday();
    setToday(day);
    const refusal = decisionRefusal(d, me, lists, day);
    if (refusal === "stale") {
      const again: DecisionState = { ...d, phase: "checking", problem: null };
      putDecision(again);
      void recheck(again, true);
      return;
    }
    if (refusal !== null) {
      if (closesDecision(refusal)) {
        closeWith(d, refusalLine(refusal, d.target));
        refreshAll();
      } else {
        problemInPanel(d, refusalLine(refusal, d.target));
      }
      return;
    }
    if (d.target.kind === "report") {
      // B9：维持会做什么取决于「Now」（任务还发布着吗、发布者暂停了吗），数据库不看「看到的那一版」。
      // 所以发送之前再读一次举报和它的「Now」：变了 → 面板说「变了」，这一次不发送；没变才发送。
      busyRef.current = true;
      setBusy(true);
      const again: DecisionState = { ...d, phase: "checking", problem: null };
      putDecision(again);
      const checked = await recheck(again, false);
      busyRef.current = false;
      setBusy(false);
      if (checked === null || checked.changed) return;
      d = checked;
    }
    const sb = getSupabase();
    if (sb === null) return;
    const name = currentRow(d.target, lists)?.name ?? null;
    const startedFor = me.accountId;
    busyRef.current = true;
    setBusy(true);
    // R2-1：浏览器里登录的已经不是这位审核人（在别的标签页换了账号）：不发（这个决定是上一个人的）。
    if (await accountChanged(sb, startedFor)) {
      busyRef.current = false;
      setBusy(false);
      return;
    }
    const result = await send(sb, d).catch((): ConnectResult<null> => ({ ok: false, code: "error" }));
    busyRef.current = false;
    setBusy(false);
    // 回答到的时候已经换了人：不显示（页面马上为新的人重新挂载）。
    if (await accountChanged(sb, startedFor)) return;
    const section = sectionOf(d.target);
    if (result.ok) {
      putDecision(null);
      if (d.target.kind === "report") setEvidence(null);
      setNotice({ section, tone: "done", line: doneLine(d.target, name) });
      moveFocus(noticeId(section));
      refreshAll();
      return;
    }
    const code = result.code;
    if (code === "stale") {
      const latest = decisionRef.current ?? d;
      const again: DecisionState = { ...latest, phase: "checking", problem: null };
      putDecision(again);
      void recheck(again, true);
      return;
    }
    if (closesDecision(code)) {
      // 解锁时卡片已经不存在（B8）：这一页开着时不再显示它。
      if (cardGone(code, d.target)) {
        const handle = d.target.id;
        setGone((prev) => new Set(prev).add(handle));
      }
      closeWith(d, refusalLine(code, d.target));
      refreshAll();
      return;
    }
    problemInPanel(d, refusalLine(code, d.target));
    // 不知道做没做成：重读全部，列表显示现在的样子。
    if (code === "error" || code === "bad_response") refreshAll();
  };

  const showMore = (section: ReviewSection) => {
    const now = shown[section];
    const firstNew = firstNewItemId(section, lists, valueOf(log), now);
    setShown((prev) => ({ ...prev, [section]: showMoreOf(prev[section]) }));
    if (firstNew !== null) moveFocus(firstNew);
  };

  /** 换查找的状态或名称：从头显示；开着的「查找」里的决定关掉（那张卡片可能不在结果里了）。 */
  const changeLookup = (next: Lookup) => {
    if (busyRef.current) return;
    setLookup(next);
    setShown((prev) => ({ ...prev, lookup: PAGE_SIZE }));
    const d = decisionRef.current;
    if (d !== null && d.target.kind === "publisher" && d.target.section === "lookup") putDecision(null);
  };
  const lookupStatus = (status: LookupStatus) => changeLookup({ ...lookup, status });
  const lookupQuery = (query: string) => changeLookup({ ...lookup, query });

  const openEvidence = async (reportId: string) => {
    if (busyRef.current) return;
    const report = lists.reports?.find((r) => r.id === reportId);
    if (report === undefined) return;
    const sb = getSupabase();
    if (sb === null) return;
    putDecision(null);
    setNotice(null);
    setEvidence({ reportId, snapshot: LOADING, now: LOADING });
    moveFocus(evidenceId(reportAnchor(reportId)));
    const fresh = await readEvidence(sb, report).catch(() => evidenceFailed(reportId));
    setEvidence((prev) => (prev !== null && prev.reportId === reportId ? fresh : prev));
  };

  const closeEvidence = () => {
    if (busyRef.current || evidence === null) return;
    const reportId = evidence.reportId;
    setEvidence(null);
    const d = decisionRef.current;
    if (d !== null && d.target.kind === "report") putDecision(null);
    moveFocus(evidenceButtonId(reportAnchor(reportId)));
  };

  const actions: ReviewActions = {
    reload,
    showMore,
    lookupStatus,
    lookupQuery,
    openEvidence: (reportId) => void openEvidence(reportId),
    closeEvidence,
    ask,
    reason,
    note,
    cancel,
    decide: () => void decide(),
  };

  return (
    <ReviewView
      identity={identity}
      onRetry={onRetry}
      data={{ today, publishers, quests, reports, locked: lockedShown, log, keys, evidence, lookup, shown, decision, notice, busy, focus }}
      actions={actions}
    />
  );
}
