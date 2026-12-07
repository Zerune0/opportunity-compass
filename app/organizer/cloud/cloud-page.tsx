"use client";

/**
 * /organizer/cloud 的页面内容（C6，客户端组件，演示模式和正式模式都一样，没有示例数据）：只负责读东西和调用
 * lib/organizer-cloud/client，界面全部在 ./cloud-view（吃 ./present 的普通状态对象）。
 *
 * - 网站没配置云端（cloudConfigured() 为 false，构建时就定了，服务器与浏览器一样）：只有一句说明和去导入页的链接，
 *   不读任何东西、不发任何请求。
 * - 其余的都在挂载之后（setTimeout）做：查登录（getSession + onAuthStateChange）→ 读自己的账号（accounts 表，
 *   与 app/account 相同的查询）→ isOrganizerAccount 决定是不是主办方。没登录时不再发请求。
 * - 不是主办方：只读一次自己以前存的汇总的清单（fetchSummaries；数据库只给自己的、没有分享的），至少有一份时列出来，
 *   只能删除（同样先确认）；读失败或一份都没有时什么都不多显示。
 * - 主办方：读团队、汇总清单（只有元数据）、可以查看的月份（有的话再读最新的一个月）；换账号时整块重新挂载（key）。
 *   每种清单的读取都有序号，只有最新发出的那次的结果会用上（先发后到的旧结果丢掉）。
 * - 保存：本机的名单经 ../imported/saved-list（lib/store）读，What-if 第 1 步的设置经 ../imported/settings（内存里），
 *   在 setTimeout 里算受保护的障碍汇总（与 ../imported/barriers-imported 相同），再 buildCloudSummary（评估日期 = 今天，
 *   ../today 在挂载后取）。交给 saveSummary 的只有这个结果（./save 发出的是它查过的 JSON 副本）、原样的标题和团队 id；
 *   名单的行从不离开这台设备。
 * - 一次只打开一份汇总（fetchSummary）；删除、移除成员、离开、删除团队先在页面里确认。移除成员时用的账号是在要求确认的
 *   那一刻按编号找到并记下的；团队清单重读之后那个编号上不再是这个账号（或团队没了）时，确认被关掉并说清单变了，
 *   不会移除别人。页面上没有任何账号 id。
 * - 有请求在进行时按钮暂不可用；每个操作的结果（做成了什么，或每个代码一句的问题）写进那个小节的状态行。
 *   「找不到」「不是成员」「不是所有者」「读不懂的回答」说明云端已经变了（或不知道变没变）：关掉确认、重读团队和清单。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cloudConfigured, getSupabase } from "@/lib/auth/supabase";
import { summarizeImportedBarriers, type ProtectedBarrierSummary } from "@/lib/joint/barrier-report-imported";
import {
  createTeam,
  deleteSummary,
  deleteTeam,
  fetchMyTeams,
  fetchOutcomeMonth,
  fetchOutcomeMonths,
  fetchSummaries,
  fetchSummary,
  joinTeam,
  leaveTeam,
  removeMember,
  resetTeamCode,
  saveSummary,
  shareSummary,
  teamCode,
  type OrganizerClientCode,
  type OrganizerResult,
  type OrganizerSummaryListItem,
  type OrganizerTeam,
} from "@/lib/organizer-cloud/client";
import { btrim, isOrganizerAccount } from "@/lib/organizer-cloud/rules";
import { buildCloudSummary } from "@/lib/organizer-cloud/summary";
import type { OutcomeAggregate } from "@/lib/outcomes";
import type { Opportunity, Scenario } from "@/lib/types";
import { importLine, type ImportLine } from "../import/present";
import { listProblemLines, needsReimport } from "../imported/present";
import { resolveSettings, useImportedSettings } from "../imported/settings";
import { useSavedList } from "../imported/saved-list";
import { importedHref } from "../imported/source";
import { CloudView } from "./cloud-view";
import {
  codeResetLine,
  confirmStillHolds,
  errorLine,
  failed,
  IDLE_ACTIONS,
  leftoverItems,
  leftTeamLine,
  listChangedLine,
  LOADING,
  memberRemovedLine,
  ready,
  sameConfirm,
  savedDoneLine,
  savePanelOf,
  sharedLine,
  summaryDeletedLine,
  summaryItems,
  teamCreatedLine,
  teamDeletedLine,
  teamView,
  unsharedLine,
  type CloudAction,
  type CloudActions,
  type Loadable,
  type Notice,
  type OpenSummary,
  type OrganizerView,
  type TeamConfirm,
} from "./present";
import { saveCloudSummary } from "./save";

/** 说明云端已经变了（或不知道变没变）的代码：关掉确认，重读团队和汇总清单。 */
const RELOAD_CODES: ReadonlySet<OrganizerClientCode> = new Set<OrganizerClientCode>(["not_found", "not_member", "not_owner", "bad_response"]);

export default function CloudPage({ demo, catalog }: { demo: boolean; catalog: Opportunity[] }) {
  if (!cloudConfigured()) return <CloudView state={{ kind: "not_configured" }} actions={IDLE_ACTIONS} />;
  return <AccountGate demo={demo} catalog={catalog} />;
}

type AccountCheck = { userId: string; result: "organizer" | "not_organizer" | "error" };

/** 登录与账号：没登录、读账号失败时只显示说明；不是主办方时只有自己以前存的汇总（能删除）。 */
function AccountGate({ demo, catalog }: { demo: boolean; catalog: Opportunity[] }) {
  // undefined = 还在查；null = 没登录。
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [account, setAccount] = useState<AccountCheck | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    let unsubscribe = () => {};
    const timer = window.setTimeout(() => {
      sb.auth.getSession().then(
        ({ data }) => {
          if (alive) setUserId(data.session?.user.id ?? null);
        },
        () => {
          if (alive) setUserId(null);
        },
      );
      const { data } = sb.auth.onAuthStateChange((_event, session) => {
        if (alive) setUserId(session?.user.id ?? null);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (typeof userId !== "string") return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      let result: AccountCheck["result"] = "error";
      try {
        const { data, error } = await sb.from("accounts").select("id, age_band, roles").eq("id", userId).maybeSingle();
        if (!error) result = isOrganizerAccount(data) ? "organizer" : "not_organizer";
      } catch {
        // 网络错误：result 仍是 error（页面给「再试一次」）。
      }
      if (alive) setAccount({ userId, result });
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [userId, attempt]);

  const retry = useCallback(() => {
    setAccount(null);
    setAttempt((n) => n + 1);
  }, []);

  const result = typeof userId === "string" && account !== null && account.userId === userId ? account.result : null;
  if (userId === null) return <CloudView state={{ kind: "signed_out" }} actions={IDLE_ACTIONS} />;
  if (userId === undefined || result === null) return <CloudView state={{ kind: "checking" }} actions={IDLE_ACTIONS} />;
  if (result === "error") return <CloudView state={{ kind: "account_error" }} actions={{ ...IDLE_ACTIONS, retryAccount: retry }} />;
  if (result === "not_organizer") return <LeftoverArea key={userId} accountId={userId} />;
  return <OrganizerArea key={userId} accountId={userId} demo={demo} catalog={catalog} />;
}

/**
 * 不是主办方（或不再是）：「没有主办方权限」一句，下面是自己以前存的汇总（只能删除）。读失败时保留已经显示的
 * （第一次就失败 = 什么都不多显示）。
 */
function LeftoverArea({ accountId }: { accountId: string }) {
  const [items, setItems] = useState<OrganizerSummaryListItem[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const busyRef = useRef(false);
  const seq = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(
    async (sb: SupabaseClient) => {
      const mine = ++seq.current;
      const r = await fetchSummaries(sb, accountId);
      if (alive.current && mine === seq.current && r.ok) setItems(r.summaries);
    },
    [accountId],
  );

  useEffect(() => {
    const sb = getSupabase();
    if (sb === null) return;
    const timer = window.setTimeout(() => {
      void load(sb);
    });
    return () => window.clearTimeout(timer);
  }, [load]);

  const actions: CloudActions = {
    ...IDLE_ACTIONS,
    askDeleteSummary: (id) => setConfirmDelete(id),
    cancel: () => setConfirmDelete(null),
    deleteSummary: (id) => {
      const sb = getSupabase();
      if (sb === null || busyRef.current) return;
      const title = items?.find((s) => s.id === id)?.title ?? "";
      busyRef.current = true;
      setBusy(true);
      setNotice(null);
      void deleteSummary(sb, id).then((r) => {
        busyRef.current = false;
        if (!alive.current) return;
        setBusy(false);
        if (r.ok) {
          setConfirmDelete(null);
          setItems((list) => (list === null ? list : list.filter((s) => s.id !== id)));
          setNotice({ tone: "done", line: summaryDeletedLine(title) });
        } else {
          if (RELOAD_CODES.has(r.code)) setConfirmDelete(null);
          setNotice({ tone: "problem", line: errorLine("delete_summary", r.code) });
        }
        void load(sb);
      });
    },
  };
  const leftover = items === null ? null : { items: leftoverItems(items), confirmDelete, busy, notice };
  return <CloudView state={{ kind: "not_organizer", leftover }} actions={actions} />;
}

/** 同一个场景对象只算一次（与 ../imported/barriers-imported 相同）。 */
const summaryCache = new WeakMap<Scenario, ProtectedBarrierSummary>();
function summaryFor(scenario: Scenario): ProtectedBarrierSummary {
  let summary = summaryCache.get(scenario);
  if (summary === undefined) {
    summary = summarizeImportedBarriers(scenario);
    summaryCache.set(scenario, summary);
  }
  return summary;
}

type Section = "save" | "summaries" | "teams";
/** 要确认的团队操作；移除成员时记下要求确认那一刻按编号找到的账号（不交给界面）。 */
type PendingTeam = { confirm: TeamConfirm; accountId: string | null };

function OrganizerArea({ accountId, demo, catalog }: { accountId: string; demo: boolean; catalog: Opportunity[] }) {
  // ── 本机的名单 → 受保护的障碍汇总 → 云端汇总 ──
  const saved = useSavedList();
  const settings = useImportedSettings();
  const record = saved.status === "saved" ? saved.record : null;
  const today = saved.status === "checking" ? null : saved.today;
  const resolved = useMemo(
    () => (record !== null && today !== null ? resolveSettings(settings, record.rows, today, catalog) : null),
    [record, today, settings, catalog],
  );
  const scenario = resolved?.scenario ?? null;
  const [computed, setComputed] = useState<{ scenario: Scenario; summary: ProtectedBarrierSummary } | null>(null);
  const summary = computed !== null && computed.scenario === scenario ? computed.summary : null;
  useEffect(() => {
    if (scenario === null || computed?.scenario === scenario) return;
    const timer = window.setTimeout(() => setComputed({ scenario, summary: summaryFor(scenario) }));
    return () => window.clearTimeout(timer);
  }, [scenario, computed]);
  const cloud = useMemo(() => (summary !== null && today !== null ? buildCloudSummary(summary, today) : null), [summary, today]);
  const panel = savePanelOf({
    saved: saved.status,
    rows: record?.rows.length ?? 0,
    listProblems: resolved === null ? [] : listProblemLines(resolved),
    reimport: resolved !== null && needsReimport(resolved),
    settingsEdited: settings.edited,
    hasScenario: scenario !== null,
    step1Href: importedHref("/organizer", demo),
    summary,
    cloud,
  });

  // ── 云端 ──
  const [teams, setTeams] = useState<Loadable<OrganizerTeam[]>>(LOADING);
  const [summaries, setSummaries] = useState<Loadable<OrganizerSummaryListItem[]>>(LOADING);
  const [months, setMonths] = useState<Loadable<string[]>>(LOADING);
  const [month, setMonth] = useState<{ period: string; data: Loadable<OutcomeAggregate> } | null>(null);
  const [open, setOpen] = useState<OpenSummary | null>(null);
  const [codes, setCodes] = useState<Readonly<Record<string, string>>>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [pendingTeam, setPendingTeam] = useState<PendingTeam | null>(null);
  const [notices, setNotices] = useState<Readonly<Record<Section, Notice>>>({ save: null, summaries: null, teams: null });
  const [busy, setBusy] = useState(false);
  const [formsVersion, setFormsVersion] = useState(0);
  const alive = useRef(true);
  const busyRef = useRef(false);
  /** 与 pendingTeam 相同（清单读回来时在回调里查它）。 */
  const pendingRef = useRef<PendingTeam | null>(null);
  /** 每种读取的序号：只有最新发出的那次的结果会用上。 */
  const seq = useRef({ teams: 0, summaries: 0, months: 0, month: 0, open: 0 });

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const setNotice = useCallback((section: Section, notice: Notice) => setNotices((n) => ({ ...n, [section]: notice })), []);
  const setPending = useCallback((pending: PendingTeam | null) => {
    pendingRef.current = pending;
    setPendingTeam(pending);
  }, []);

  const loadTeams = useCallback(
    async (sb: SupabaseClient) => {
      const mine = ++seq.current.teams;
      const r = await fetchMyTeams(sb, accountId);
      if (!alive.current || mine !== seq.current.teams) return;
      setTeams(r.ok ? ready(r.teams) : failed(r.code));
      // 确认期间清单变了：那个编号上不再是记下的账号，或团队没了 → 关掉确认，说清单变了。
      const pending = pendingRef.current;
      if (r.ok && pending !== null && !confirmStillHolds(pending.confirm, pending.accountId, r.teams)) {
        setPending(null);
        setNotice("teams", { tone: "problem", line: listChangedLine() });
      }
    },
    [accountId, setNotice, setPending],
  );
  const loadSummaries = useCallback(
    async (sb: SupabaseClient) => {
      const mine = ++seq.current.summaries;
      const r = await fetchSummaries(sb, accountId);
      if (alive.current && mine === seq.current.summaries) setSummaries(r.ok ? ready(r.summaries) : failed(r.code));
    },
    [accountId],
  );
  const loadMonth = useCallback(async (sb: SupabaseClient, period: string) => {
    const mine = ++seq.current.month;
    setMonth({ period, data: LOADING });
    const r = await fetchOutcomeMonth(sb, period);
    if (!alive.current || mine !== seq.current.month) return;
    setMonth({ period, data: r.ok ? ready(r.aggregate) : failed(r.code) });
  }, []);
  const loadMonths = useCallback(
    async (sb: SupabaseClient) => {
      const mine = ++seq.current.months;
      const r = await fetchOutcomeMonths(sb);
      if (!alive.current || mine !== seq.current.months) return;
      setMonths(r.ok ? ready(r.periods) : failed(r.code));
      if (r.ok && r.periods.length > 0) void loadMonth(sb, r.periods[0]);
    },
    [loadMonth],
  );
  /** 云端可能变了：重读团队和汇总清单。 */
  const reloadLists = useCallback(
    (sb: SupabaseClient) => {
      void loadTeams(sb);
      void loadSummaries(sb);
    },
    [loadTeams, loadSummaries],
  );

  // 挂载之后读三样东西。
  useEffect(() => {
    const sb = getSupabase();
    if (sb === null) return;
    const timer = window.setTimeout(() => {
      void loadTeams(sb);
      void loadSummaries(sb);
      void loadMonths(sb);
    });
    return () => window.clearTimeout(timer);
  }, [loadTeams, loadSummaries, loadMonths]);

  /**
   * 执行一个操作：一次只做一个；成功时 done 给状态行的句子（null = 不说），失败时写那个代码的句子。
   * RELOAD_CODES（云端已经变了，或不知道变没变）：先关掉确认（免得重读之后又说「清单变了」盖掉这一句），再重读清单。
   */
  const run = useCallback(
    async <T extends object>(
      section: Section,
      action: CloudAction,
      call: (sb: SupabaseClient) => Promise<OrganizerResult<T>>,
      done: (result: { ok: true } & T, sb: SupabaseClient) => ImportLine | null,
    ) => {
      const sb = getSupabase();
      if (sb === null || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setNotice(section, null);
      try {
        const r = await call(sb);
        if (!alive.current) return;
        if (r.ok) {
          const line = done(r, sb);
          setNotice(section, line === null ? null : { tone: "done", line });
        } else {
          setNotice(section, { tone: "problem", line: errorLine(action, r.code) });
          if (RELOAD_CODES.has(r.code)) {
            setConfirmDelete(null);
            setPending(null);
            reloadLists(sb);
          }
        }
      } finally {
        busyRef.current = false;
        if (alive.current) setBusy(false);
      }
    },
    [reloadLists, setNotice, setPending],
  );

  const teamList = teams.status === "ready" ? teams.value : [];
  const summaryList = summaries.status === "ready" ? summaries.value : [];
  const teamName = (id: string) => teamList.find((t) => t.id === id)?.name ?? "";
  /** 自己的汇总的标题（分享、取消分享、删除只对自己的）；读不到时为空字符串。 */
  const summaryTitle = (id: string) => summaryList.find((s) => s.id === id)?.title ?? "";
  /** 打开时的标题和标签（别人的汇总没有标题，用标签）。 */
  const summaryName = (id: string): { title: string | null; label: OpenSummary["label"] } => {
    const s = summaryList.find((x) => x.id === id);
    return {
      title: s?.mine ? s.title : null,
      label: { date: s?.label.evaluation_date ?? null, students: s?.label.students ?? null },
    };
  };
  const dropCode = (teamId: string) =>
    setCodes((c) => {
      const next = { ...c };
      delete next[teamId];
      return next;
    });
  /** 确认对不上了：关掉，说清单变了，什么都不发。 */
  const dropConfirm = () => {
    setPending(null);
    setNotice("teams", { tone: "problem", line: listChangedLine() });
  };

  const actions: CloudActions = {
    retryAccount: () => undefined,
    reload: (section) => {
      const sb = getSupabase();
      if (sb === null) return;
      if (section === "summaries") {
        setSummaries(LOADING);
        void loadSummaries(sb);
      } else if (section === "teams") {
        setTeams(LOADING);
        void loadTeams(sb);
      } else {
        setMonths(LOADING);
        void loadMonths(sb);
      }
    },
    save: (title, teamId) => {
      if (panel.kind !== "ready") return;
      const summaryToSave = panel.cloud;
      void run(
        "save",
        "save",
        (sb) => saveCloudSummary((input) => saveSummary(sb, input), title, summaryToSave, teamId),
        (_r, sb) => {
          setFormsVersion((v) => v + 1);
          void loadSummaries(sb);
          return savedDoneLine(btrim(title));
        },
      );
    },
    openSummary: (id) => {
      const sb = getSupabase();
      if (sb === null) return;
      const mine = ++seq.current.open;
      setOpen({ id, ...summaryName(id), body: LOADING });
      void fetchSummary(sb, id).then((r) => {
        if (!alive.current || mine !== seq.current.open) return;
        setOpen((o) => (o !== null && o.id === id ? { ...o, body: r.ok ? ready(r.summary) : failed(r.code) } : o));
        // 「找不到」的句子说页面已经显示当前的清单：重读。
        if (!r.ok && RELOAD_CODES.has(r.code)) reloadLists(sb);
      });
    },
    closeSummary: () => {
      seq.current.open += 1;
      setOpen(null);
    },
    shareSummary: (id, teamId) => {
      const title = summaryTitle(id);
      const team = teamId === null ? "" : teamName(teamId);
      void run(
        "summaries",
        "share",
        (sb) => shareSummary(sb, id, teamId),
        (_r, sb) => {
          void loadSummaries(sb);
          return teamId === null ? unsharedLine(title) : sharedLine(title, team);
        },
      );
    },
    askDeleteSummary: (id) => {
      setPending(null);
      setConfirmDelete(id);
    },
    deleteSummary: (id) => {
      const title = summaryTitle(id);
      void run(
        "summaries",
        "delete_summary",
        (sb) => deleteSummary(sb, id),
        (_r, sb) => {
          setConfirmDelete(null);
          setOpen((o) => (o !== null && o.id === id ? null : o));
          void loadSummaries(sb);
          return summaryDeletedLine(title);
        },
      );
    },
    createTeam: (name) => {
      void run(
        "teams",
        "create_team",
        (sb) => createTeam(sb, name),
        (_r, sb) => {
          setFormsVersion((v) => v + 1);
          void loadTeams(sb);
          return teamCreatedLine(btrim(name));
        },
      );
    },
    joinTeam: (code) => {
      void run(
        "teams",
        "join_team",
        (sb) => joinTeam(sb, code),
        (_r, sb) => {
          setFormsVersion((v) => v + 1);
          reloadLists(sb);
          return importLine("import.cloud.teams.joined");
        },
      );
    },
    showCode: (teamId) => {
      void run(
        "teams",
        "team_code",
        (sb) => teamCode(sb, teamId),
        (r) => {
          setCodes((c) => ({ ...c, [teamId]: r.code }));
          return null;
        },
      );
    },
    hideCode: dropCode,
    resetCode: (teamId) => {
      const team = teamName(teamId);
      void run(
        "teams",
        "reset_code",
        (sb) => resetTeamCode(sb, teamId),
        (r) => {
          // 已经显示着的码换成新的；没显示时仍不显示。
          setCodes((c) => (teamId in c ? { ...c, [teamId]: r.code } : c));
          return codeResetLine(team);
        },
      );
    },
    askTeam: (confirm) => {
      setConfirmDelete(null);
      const member = confirm.kind === "remove_member" ? teamList.find((t) => t.id === confirm.teamId)?.members[confirm.n - 1] : undefined;
      setPending({ confirm, accountId: member?.account_id ?? null });
    },
    confirmTeam: (asked) => {
      const pending = pendingRef.current;
      // 确认框里的和记下的对不上、团队清单已经变了、要移除的人找不到或是自己：关掉确认，说清单变了，什么都不发。
      if (
        pending === null ||
        !sameConfirm(pending.confirm, asked) ||
        (teams.status === "ready" && !confirmStillHolds(pending.confirm, pending.accountId, teams.value)) ||
        (pending.confirm.kind === "remove_member" && (pending.accountId === null || pending.accountId === accountId))
      ) {
        dropConfirm();
        return;
      }
      const { confirm, accountId: memberId } = pending;
      const team = teamName(confirm.teamId);
      const finish = (sb: SupabaseClient, line: ImportLine) => {
        setPending(null);
        reloadLists(sb);
        return line;
      };
      if (confirm.kind === "remove_member" && memberId !== null) {
        void run(
          "teams",
          "remove_member",
          (sb) => removeMember(sb, confirm.teamId, memberId),
          (_r, sb) => {
            dropCode(confirm.teamId);
            return finish(sb, memberRemovedLine(confirm.n, team));
          },
        );
      } else if (confirm.kind === "leave_team") {
        void run(
          "teams",
          "leave_team",
          (sb) => leaveTeam(sb, confirm.teamId),
          (_r, sb) => finish(sb, leftTeamLine(team)),
        );
      } else if (confirm.kind === "delete_team") {
        void run(
          "teams",
          "delete_team",
          (sb) => deleteTeam(sb, confirm.teamId),
          (_r, sb) => {
            dropCode(confirm.teamId);
            return finish(sb, teamDeletedLine(team));
          },
        );
      }
    },
    cancel: () => {
      setConfirmDelete(null);
      setPending(null);
    },
    showMonth: (period) => {
      const sb = getSupabase();
      if (sb !== null) void loadMonth(sb, period);
    },
  };

  const view: OrganizerView = {
    busy,
    formsVersion,
    save: { panel, notice: notices.save },
    summaries: {
      list: summaries.status === "ready" ? ready(summaryItems(summaries.value, teamList)) : summaries,
      open,
      confirmDelete,
      notice: notices.summaries,
    },
    teams: {
      list: teams.status === "ready" ? ready(teams.value.map((t) => teamView(t, accountId, codes[t.id] ?? null))) : teams,
      confirm: pendingTeam?.confirm ?? null,
      notice: notices.teams,
    },
    outcomes: { months, month },
  };
  return <CloudView state={{ kind: "organizer", organizer: view }} actions={actions} />;
}
