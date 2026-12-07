"use client";

/**
 * /connect/cloud/sharing 的容器（客户端组件）：身份（../use-identity）、读数据、保存和其余操作；界面全部在 ./sharing-view。
 *
 * - 身份准备好之后（挂载之后、setTimeout 里）才读，四组各自重读：
 *   分享（这台设备上的档案 = lib/store 的 loadProfile；词表、自己的设置、现在的卡片）；收到的邀请（和今天 = ../today 的
 *   cloudToday()，只在 effect 和事件处理里取）；屏蔽的发布者；自己的举报和今天的计数。开关关着、没登录、没有账号时
 *   什么都不读（effect 在 getSupabase 之前就返回）。
 * - 第一次读到设置时，表单从存着的内容开始（./present 的 initialDraft，审核 A 的 M2）；之后每次读到的设置是被审核锁定的，
 *   总开关就关上（审核 A 的 L1：锁定后只能保存「关着」）。
 * - 换了登录的人：整块按账号重新挂载（key），上一个人的数据、选择和表单不会留在页面上。还在进行的操作在每个请求之前和
 *   收到回答之后看登录的人还是不是这个账号（../same-account，审核 A 的 L2）：换了人就不再发、不再显示。
 * - 保存（决定 2、7、12）：勾选「和大人谈过」只算这一次按「Save」——一按就清掉（不论之后被页面拒绝、被数据库拒绝还是
 *   存好了）。先再读一次这台设备上的档案，和页面上显示的不一样就不保存（说档案变了）；再用 ./present 的 planSave 检查
 *   （不通过就不发请求；开着分享却什么都没选也不发）。然后再读一次存着的设置（审核 R2-5）：分享开没开、锁没锁和表单
 *   做的时候（builtFrom）不一样了——在别的标签页或设备上改的——就不保存，表单按再读到的重新做，说一句；一样的话按
 *   再读到的那一行定下要不要先停止：分享正开着、这次要关掉时先 stopSharing，再 saveTalentSettings。
 *   词表没读到时，存着的标签也算能分享（审核 R2-4，./present 的 withStoredTags），直接保存不会丢掉它们。
 *   停止做了、保存没成时说清楚停止已经做了（审核 A 的 L4）。数据库说要「和大人谈过」时重读身份（年龄段可能变了，
 *   重读后页面显示勾选）。之后安静地重读设置和卡片（先停止了的话也重读邀请）。
 * - 停止分享、删除（就地确认）、回应邀请（先用 rules 的 respondInvitationRefusal 检查）、解除屏蔽（就地确认，按发布者记，
 *   列表变了问题就关掉：审核 A 的 M1）、举报（同 ../quests/quests-page）：一次只做一件事（busy），结果显示在那一节或
 *   那一条上，焦点移到结果。读失败后的「Try again」把焦点移到那一节的标题（审核 A 的 L7）。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/auth/supabase";
import {
  deleteTalentSettings,
  fetchDailyCounts,
  fetchMyBlocks,
  fetchMyInvitations,
  fetchMyReports,
  fetchMyTalentCard,
  fetchMyTalentSettings,
  fetchVocabulary,
  fileReport,
  respondInvitation,
  saveTalentSettings,
  stopSharing,
  unblockPublisher,
  type BlockRow,
  type ConnectClientError,
  type MyInvitationRow,
  type OwnReportRow,
} from "@/lib/connect/cloud/client";
import { respondInvitationRefusal, type InvitationResponse, type ReportReason } from "@/lib/connect/cloud/rules";
import { loadProfile } from "@/lib/store";
import { cloudErrorKey } from "../errors";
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
  problemNotice,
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
} from "../quests/present";
import { accountChanged } from "../same-account";
import { ownReportId, YOUR_REPORTS_ID } from "../quests/ui";
import { cloudLine, type CloudLine } from "../text";
import { cloudToday } from "../today";
import { useIdentity, type IdentityState } from "../use-identity";
import {
  blockViews,
  BLOCKS_ID,
  DELETE_ID,
  DELETE_QUESTION_ID,
  EMPTY_DRAFT,
  FORM_ID,
  INBOX_ID,
  changedElsewhere,
  formBasis,
  initialDraft,
  invitationAnchor,
  NOW_ID,
  openUnblock,
  planSave,
  RESPONSE_DONE_KEYS,
  SAVE_PROBLEM_ID,
  sameSettings,
  savedKey,
  settingsToSave,
  stoppedButNotSavedLine,
  toggled,
  unblockButtonId,
  unblockQuestion,
  unblockQuestionId,
  vocabularyOf,
  withStoredTags,
  type FormBasis,
  type ShareDraft,
  type UnblockQuestion,
} from "./present";
import { SharingView, type DraftActions, type SharingActions, type ShareSource } from "./sharing-view";

export default function SharingPage() {
  const { identity, retry, refresh } = useIdentity();
  const key = identity.kind === "ready" ? identity.identity.accountId : identity.kind;
  return <SharingArea key={key} identity={identity} onRetry={retry} onIdentityStale={refresh} />;
}

/** 数据库的回答说明锁定了（审核人关掉了分享）：重读设置，页面显示锁定的样子。 */
const meansLocked = (code: ConnectClientError): boolean => code === "sharing_locked";
/** 数据库的回答说明年龄段和页面以为的不一样：重读身份。 */
const meansAgeBandChanged = (code: ConnectClientError): boolean => code === "adult_confirmation_required" || code === "adults_only_accept";

function SharingArea({
  identity,
  onRetry,
  onIdentityStale,
}: {
  identity: IdentityState;
  onRetry: () => void;
  onIdentityStale: () => void;
}) {
  const me = identity.kind === "ready" ? identity.identity : null;
  const accountId = me === null ? null : me.accountId;
  const ageBand = me === null ? null : me.account.ageBand;

  const [share, setShare] = useState<Loadable<ShareSource>>(LOADING);
  const [shareRequest, setShareRequest] = useState(0);
  const [draft, setDraft] = useState<ShareDraft>(EMPTY_DRAFT);
  const draftReady = useRef(false);
  /** R2-5：表单的总开关是按存着的哪种状态做的（之后安静的重读不改它；只有页面自己改了开关、或按读到的重做表单时才改）。 */
  const builtFrom = useRef<FormBasis>(formBasis(null));
  const [saveProblem, setSaveProblem] = useState<CloudLine | null>(null);
  const [askingDelete, setAskingDelete] = useState(false);

  const [invitations, setInvitations] = useState<Loadable<readonly MyInvitationRow[]>>(LOADING);
  const [invitationsRequest, setInvitationsRequest] = useState(0);
  const [today, setToday] = useState<string | null>(null);
  const [shownInvitations, setShownInvitations] = useState(PAGE_SIZE);

  const [blocks, setBlocks] = useState<Loadable<readonly BlockRow[]>>(LOADING);
  const [blocksRequest, setBlocksRequest] = useState(0);
  const [unblocking, setUnblocking] = useState<UnblockQuestion | null>(null);

  const [reports, setReports] = useState<Loadable<readonly OwnReportRow[]>>(LOADING);
  const [reportsRequest, setReportsRequest] = useState(0);
  const [reportedToday, setReportedToday] = useState<number | null>(null);
  const [shownReports, setShownReports] = useState(PAGE_SIZE);

  const [form, setForm] = useState<ReportForm | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  const busyRef = useRef(false);

  // 分享：这台设备上的档案、词表、自己的设置、现在的卡片。
  useEffect(() => {
    if (accountId === null) return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      const profile = loadProfile();
      Promise.all([fetchVocabulary(sb), fetchMyTalentSettings(sb), fetchMyTalentCard(sb)]).then(
        ([vocabularyResult, settings, card]) => {
          if (!alive) return;
          if (!settings.ok) {
            setShare({ kind: "error", code: settings.code });
            return;
          }
          // R2-4：数据库的词表没读到时，存着的标签也算能分享。
          const vocabulary = withStoredTags(vocabularyOf(vocabularyResult), settings.value);
          setShare({ kind: "ready", value: { profile, vocabulary, settings: settings.value, card: loaded(card) } });
          if (!draftReady.current) {
            // 决定 12 / M2：第一次读到时从存着的内容开始（没保存过时每一项都不选）。
            draftReady.current = true;
            builtFrom.current = formBasis(settings.value);
            setDraft(initialDraft(settings.value, profile, vocabulary));
          } else if (settings.value !== null && settings.value.locked_by_review) {
            // L1：审核人在页面开着时锁定了分享：总开关关上（锁定时只能保存「关着」，开关也不能再打开）。
            builtFrom.current = formBasis(settings.value);
            setDraft((d) => ({ ...d, sharingOn: false }));
          }
        },
        () => {
          if (alive) setShare({ kind: "error", code: "error" });
        },
      );
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [accountId, shareRequest]);

  // 收到的邀请（和今天，用来判断截止日期）。
  useEffect(() => {
    if (accountId === null) return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      const day = cloudToday();
      fetchMyInvitations(sb).then(
        (r) => {
          if (!alive) return;
          setToday(day);
          setInvitations(loaded(r));
        },
        () => {
          if (alive) setInvitations({ kind: "error", code: "error" });
        },
      );
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [accountId, invitationsRequest]);

  // 屏蔽的发布者。
  useEffect(() => {
    if (accountId === null) return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      fetchMyBlocks(sb).then(
        (r) => {
          if (alive) setBlocks(loaded(r));
        },
        () => {
          if (alive) setBlocks({ kind: "error", code: "error" });
        },
      );
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [accountId, blocksRequest]);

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
  // 「Try again」：先显示正在读，焦点移到那一节的标题（按钮随即消失，L7）；
  // 操作之后的 refresh：安静地重读（读到之前继续显示现在的内容）。
  const reloadShare = useCallback(() => {
    setShare(LOADING);
    setShareRequest((n) => n + 1);
    // L3：重读之后表单显示的内容可能不同了，勾选要为这一次重新打。
    setDraft((d) => ({ ...d, confirmed: false }));
    moveFocus(headingId(NOW_ID));
  }, [moveFocus]);
  const reloadInvitations = useCallback(() => {
    setInvitations(LOADING);
    setInvitationsRequest((n) => n + 1);
    moveFocus(headingId(INBOX_ID));
  }, [moveFocus]);
  const reloadBlocks = useCallback(() => {
    setBlocks(LOADING);
    setBlocksRequest((n) => n + 1);
    moveFocus(headingId(BLOCKS_ID));
  }, [moveFocus]);
  const reloadReports = useCallback(() => {
    setReports(LOADING);
    setReportsRequest((n) => n + 1);
    moveFocus(headingId(YOUR_REPORTS_ID));
  }, [moveFocus]);
  const refreshShare = useCallback(() => setShareRequest((n) => n + 1), []);
  const refreshInvitations = useCallback(() => setInvitationsRequest((n) => n + 1), []);
  const refreshBlocks = useCallback(() => setBlocksRequest((n) => n + 1), []);
  const refreshReports = useCallback(() => setReportsRequest((n) => n + 1), []);

  const start = () => {
    busyRef.current = true;
    setBusy(true);
  };
  const finish = () => {
    busyRef.current = false;
    setBusy(false);
  };

  // ── 选择和保存 ──

  const edit = (change: (d: ShareDraft) => ShareDraft) => {
    if (busyRef.current) return;
    setDraft(change);
    setSaveProblem(null);
  };
  const save = async () => {
    if (busyRef.current || share.kind !== "ready" || accountId === null) return;
    const source = share.value;
    const shownProfile = source.profile;
    if (shownProfile === null) return;
    // 决定 7：勾选只算这一次按「Save」——一按就清掉（下面用的 draft 是按的时候的那一份）。
    setDraft((d) => ({ ...d, confirmed: false }));
    // 页面显示的是读到时的档案；这台设备上的档案变了就不保存（存下来的必须和预览完全一样）。
    const fresh = loadProfile();
    const shown = settingsToSave(shownProfile, draft, source.vocabulary, ageBand);
    if (fresh === null || !sameSettings(settingsToSave(fresh, draft, source.vocabulary, ageBand), shown)) {
      setShare({ kind: "ready", value: { ...source, profile: fresh } });
      setNotice({ anchor: FORM_ID, tone: "problem", line: cloudLine("connect.cloud.sharing.form.profile_changed") });
      moveFocus(noticeId(FORM_ID));
      return;
    }
    const first = planSave({ profile: shownProfile, draft, vocabulary: source.vocabulary, ageBand, row: source.settings });
    if (first.kind === "refused") {
      setSaveProblem(first.problem);
      moveFocus(SAVE_PROBLEM_ID);
      if (first.problem.key === cloudErrorKey("sharing_locked", "write")) refreshShare();
      return;
    }
    const sb = getSupabase();
    if (sb === null) return;
    const startedFor = accountId;
    start();
    setSaveProblem(null);
    setNotice(null);
    // L2：换了登录的人就不发（这些选择是上一个人的）。
    if (await accountChanged(sb, startedFor)) {
      finish();
      return;
    }
    // R2-5：先再读一次存着的设置。分享开没开、锁没锁和表单做的时候不一样了（在别处改的）：这一次不保存，
    // 表单按再读到的重新做，说一句。读不到：也不保存。
    const again = await fetchMyTalentSettings(sb).catch(() => ({ ok: false, code: "error" }) as const);
    if (await accountChanged(sb, startedFor)) {
      finish();
      return;
    }
    if (!again.ok) {
      finish();
      setSaveProblem(cloudLine(cloudErrorKey(again.code)));
      moveFocus(SAVE_PROBLEM_ID);
      return;
    }
    const stored = again.value;
    if (changedElsewhere(builtFrom.current, stored)) {
      finish();
      const vocabulary = withStoredTags(source.vocabulary, stored);
      builtFrom.current = formBasis(stored);
      setShare({ kind: "ready", value: { ...source, vocabulary, settings: stored } });
      setDraft(initialDraft(stored, shownProfile, vocabulary));
      setNotice({ anchor: FORM_ID, tone: "problem", line: cloudLine("connect.cloud.sharing.form.changed_elsewhere") });
      moveFocus(noticeId(FORM_ID));
      // 「现在发布者看到什么」也按现在的重读（卡片）。
      refreshShare();
      return;
    }
    // 按再读到的那一行定下要不要先停止（和表单做的时候同样开着 / 关着）。
    const plan = planSave({ profile: shownProfile, draft, vocabulary: source.vocabulary, ageBand, row: stored });
    if (plan.kind === "refused") {
      finish();
      setSaveProblem(plan.problem);
      moveFocus(SAVE_PROBLEM_ID);
      return;
    }
    let stopped = false;
    if (plan.stopFirst) {
      // 决定 2：先停止分享（待回应的邀请被拒绝），再存 sharing_on: false。
      const stop = await stopSharing(sb);
      if (await accountChanged(sb, startedFor)) {
        finish();
        return;
      }
      if (!stop.ok) {
        finish();
        setSaveProblem(cloudLine(cloudErrorKey(stop.code, "write")));
        moveFocus(SAVE_PROBLEM_ID);
        refreshShare();
        refreshInvitations();
        return;
      }
      stopped = true;
      builtFrom.current = { ...builtFrom.current, sharingOn: false };
    }
    const result = await saveTalentSettings(sb, plan.settings, plan.confirmedWithAdult);
    finish();
    if (await accountChanged(sb, startedFor)) return;
    if (result.ok) {
      // 存着的就是表单上的：之后按它比较。
      builtFrom.current = { ...builtFrom.current, sharingOn: plan.settings.sharing_on };
      setNotice(doneNotice(FORM_ID, savedKey(plan.settings, stopped)));
      moveFocus(noticeId(FORM_ID));
    } else if (stopped) {
      // L4：停止已经做了（邀请已拒绝），只有其余的改动没存上（或不知道存没存上）。
      setNotice({ anchor: FORM_ID, tone: "problem", line: stoppedButNotSavedLine(result.code) });
      if (result.code !== "error" && result.code !== "bad_response") setSaveProblem(cloudLine(cloudErrorKey(result.code, "write")));
      moveFocus(noticeId(FORM_ID));
    } else {
      setSaveProblem(cloudLine(cloudErrorKey(result.code, "write")));
      moveFocus(SAVE_PROBLEM_ID);
    }
    if (!result.ok && meansAgeBandChanged(result.code)) onIdentityStale();
    refreshShare();
    if (stopped) refreshInvitations();
  };

  const draftActions: DraftActions = {
    sharingOn: (on) => edit((d) => ({ ...d, sharingOn: on })),
    skill: (name, on) => edit((d) => ({ ...d, skills: toggled(d.skills, name, on) })),
    shareInterests: (on) => edit((d) => ({ ...d, shareInterests: on })),
    evidence: (id, on) => edit((d) => ({ ...d, evidenceIds: toggled(d.evidenceIds, id, on) })),
    note: (text) => edit((d) => ({ ...d, note: text })),
    confirmed: (on) => edit((d) => ({ ...d, confirmed: on })),
    save: () => void save(),
  };

  // ── 停止分享、删除 ──

  const stop = async () => {
    if (busyRef.current || accountId === null) return;
    const sb = getSupabase();
    if (sb === null) return;
    const startedFor = accountId;
    start();
    setNotice(null);
    if (await accountChanged(sb, startedFor)) {
      finish();
      return;
    }
    const result = await stopSharing(sb);
    finish();
    if (await accountChanged(sb, startedFor)) return;
    if (result.ok) {
      builtFrom.current = { ...builtFrom.current, sharingOn: false };
      setDraft((d) => ({ ...d, sharingOn: false }));
      setNotice(doneNotice(NOW_ID, "connect.cloud.sharing.stop.done"));
    } else {
      setNotice(problemNotice(NOW_ID, result.code));
    }
    moveFocus(noticeId(NOW_ID));
    refreshShare();
    refreshInvitations();
  };

  const askDelete = () => {
    if (busyRef.current) return;
    setAskingDelete(true);
    moveFocus(DELETE_QUESTION_ID);
  };
  const cancelDelete = () => {
    if (busyRef.current) return;
    setAskingDelete(false);
    moveFocus(DELETE_ID);
  };
  const confirmDelete = async () => {
    if (busyRef.current || accountId === null) return;
    const sb = getSupabase();
    if (sb === null) return;
    const startedFor = accountId;
    start();
    setNotice(null);
    if (await accountChanged(sb, startedFor)) {
      finish();
      return;
    }
    const result = await deleteTalentSettings(sb);
    finish();
    if (await accountChanged(sb, startedFor)) return;
    setAskingDelete(false);
    if (result.ok) {
      // 存着的都清掉了：表单也回到什么都没选（和存着的一致）。
      builtFrom.current = { ...builtFrom.current, sharingOn: false };
      setDraft(EMPTY_DRAFT);
      setNotice(doneNotice(NOW_ID, "connect.cloud.sharing.delete.done"));
    } else {
      setNotice(problemNotice(NOW_ID, result.code));
    }
    moveFocus(noticeId(NOW_ID));
    refreshShare();
    refreshInvitations();
  };

  // ── 邀请 ──

  const respond = async (invitationId: string, action: InvitationResponse) => {
    if (busyRef.current || invitations.kind !== "ready" || accountId === null) return;
    const row = invitations.value.find((r) => r.id === invitationId);
    if (row === undefined) return;
    const anchor = invitationAnchor(invitationId);
    const locked = share.kind === "ready" && share.value.settings?.locked_by_review === true;
    const refusal = respondInvitationRefusal({
      ageBand,
      action,
      status: row.status,
      publisherStatus: row.publisher_status,
      questStatus: row.quest_status,
      locked,
    });
    if (refusal !== null) {
      setNotice(problemNotice(anchor, refusal));
      moveFocus(noticeId(anchor));
      return;
    }
    const sb = getSupabase();
    if (sb === null) return;
    const startedFor = accountId;
    start();
    setNotice(null);
    if (await accountChanged(sb, startedFor)) {
      finish();
      return;
    }
    const result = await respondInvitation(sb, invitationId, action);
    finish();
    if (await accountChanged(sb, startedFor)) return;
    setNotice(result.ok ? doneNotice(anchor, RESPONSE_DONE_KEYS[action]) : problemNotice(anchor, result.code));
    moveFocus(noticeId(anchor));
    refreshInvitations();
    if (action === "block") refreshBlocks();
    if (!result.ok && meansLocked(result.code)) refreshShare();
    if (!result.ok && meansAgeBandChanged(result.code)) onIdentityStale();
  };

  const showMoreInvitations = () => {
    const next = invitations.kind === "ready" ? invitations.value[shownInvitations] : undefined;
    setShownInvitations(showMore);
    if (next !== undefined) moveFocus(invitationAnchor(next.id));
  };

  // ── 屏蔽（M1：问题按发布者记；列表变了问题就算关了，「Yes, unblock」什么都不发）──

  const askUnblock = (publisherId: string) => {
    if (busyRef.current || blocks.kind !== "ready") return;
    const view = blockViews(blocks.value).find((b) => b.publisherId === publisherId);
    if (view === undefined) return;
    setUnblocking(unblockQuestion(blocks.value, publisherId));
    moveFocus(unblockQuestionId(view.anchor));
  };
  const cancelUnblock = () => {
    if (busyRef.current || unblocking === null) return;
    const open = blocks.kind === "ready" ? openUnblock(unblocking, blocks.value) : null;
    setUnblocking(null);
    if (open !== null) moveFocus(unblockButtonId(open.anchor));
  };
  const confirmUnblock = async () => {
    if (busyRef.current || unblocking === null || accountId === null) return;
    const open = blocks.kind === "ready" ? openUnblock(unblocking, blocks.value) : null;
    if (open === null) {
      // 问的时候的列表已经变了：问题已经不显示，不解除任何人。
      setUnblocking(null);
      return;
    }
    const sb = getSupabase();
    if (sb === null) return;
    const startedFor = accountId;
    const publisherId = unblocking.publisherId;
    start();
    setNotice(null);
    if (await accountChanged(sb, startedFor)) {
      finish();
      return;
    }
    const result = await unblockPublisher(sb, publisherId);
    finish();
    if (await accountChanged(sb, startedFor)) return;
    setUnblocking(null);
    setNotice(result.ok ? doneNotice(BLOCKS_ID, "connect.cloud.sharing.blocks.done") : problemNotice(BLOCKS_ID, result.code));
    moveFocus(noticeId(BLOCKS_ID));
    refreshBlocks();
    // 被屏蔽的邀请改成了已拒绝。
    if (result.ok) refreshInvitations();
  };

  // ── 你的举报、举报表单（同 ../quests/quests-page）──

  const showMoreReports = () => {
    const hasMore = reports.kind === "ready" && reports.value.length > shownReports;
    const firstNew = shownReports;
    setShownReports(showMore);
    if (hasMore) moveFocus(ownReportId(firstNew));
  };

  const openReport = (target: ReportTarget) => {
    if (busyRef.current) return;
    setForm(openReportForm(target));
    setNotice(null);
    moveFocus(`${reportFormId(target)}-heading`);
  };
  const cancelReport = () => {
    if (form === null || busyRef.current) return;
    const target = form.target;
    setForm(null);
    moveFocus(reportButtonId(target));
  };
  const chooseReason = (reason: ReportReason) => setForm((f) => (f === null ? f : { ...f, reason, problem: null }));
  const editDetails = (details: string) => setForm((f) => (f === null ? f : { ...f, details }));

  const submitReport = async () => {
    if (form === null || busyRef.current || accountId === null) return;
    const problem = reportProblem(form, reportedToday);
    if (problem !== null || form.reason === null) {
      setForm({ ...form, problem });
      moveFocus(`${reportFormId(form.target)}-problem`);
      return;
    }
    const sb = getSupabase();
    if (sb === null) return;
    const startedFor = accountId;
    start();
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
    if (result.code === "error" || result.code === "bad_response" || result.code === "daily_limit") refreshReports();
  };

  const actions: SharingActions = {
    reloadShare,
    reloadInvitations,
    reloadBlocks,
    reloadReports,
    draft: draftActions,
    stop: () => void stop(),
    askDelete,
    cancelDelete,
    confirmDelete: () => void confirmDelete(),
    respond: (invitationId, action) => void respond(invitationId, action),
    askUnblock,
    cancelUnblock,
    confirmUnblock: () => void confirmUnblock(),
    showMoreInvitations,
    showMoreReports,
    report: {
      open: openReport,
      reason: chooseReason,
      details: editDetails,
      cancel: cancelReport,
      submit: () => void submitReport(),
    },
  };

  return (
    <SharingView
      identity={identity}
      onRetry={onRetry}
      data={{
        share,
        draft,
        saveProblem,
        askingDelete,
        invitations,
        today,
        shownInvitations,
        blocks,
        unblocking,
        reports,
        shownReports,
        reportedToday,
        form,
        notice,
        busy,
        focus,
      }}
      actions={actions}
    />
  );
}
