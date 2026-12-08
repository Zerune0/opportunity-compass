"use client";

/**
 * /connect/cloud/publisher 的容器（客户端组件）：身份（../use-identity）、读数据、每个动作；界面全部在 ./publisher-view。
 *
 * - 有发布者资料、身份准备好之后（挂载之后、setTimeout 里）才读：fetchMyQuests、fetchLimits、fetchDailyCounts（今天 =
 *   ../today 的 cloudToday()，只在 effect 和事件处理里取）。开关关着、没登录、没有账号、还没注册时什么都不读
 *   （effect 在 getSupabase 之前就返回）。换了登录的人：整块按账号重新挂载（key），上一个人的数据和表单不会留下。
 * - 注册、改资料之后调用 refresh()（身份里的发布者资料和状态跟着更新）。
 * - 每个写操作之前先用 ./present 和 rules 的同一套规则预先检查，不通过就不发请求；数据库的回答为准：
 *   写失败时显示那个代码的一句（不知道做没做成时说清楚），并重读列表。一次只做一件事（busy）。
 * - 预先检查要用的东西在检查之前重读，不用页面加载时的那一份（B2、B7）：改资料之前重读自己的发布者资料，按现在的状态
 *   决定要不要先问「会退回未核实」（决定 9），保存之后说的话也按它；送审之前重读今天的计数和自己的状态。读不到的
 *   当作不知道：资料不保存（说读不到），送审交给数据库判断（页面只拒绝确定会被拒绝的）。
 * - 每个写请求之前和收到回答之后都看浏览器里登录的人还是不是这个账号（../same-account，审核 R2-1，同学生页面）：
 *   换了人就不发、不显示。
 * - 学生看不到的链接（../safe-link 不显示的地址）在保存之前就拒绝，说要照浏览器地址栏复制的样子贴（T-1）；
 *   以前存下的草稿里有这样的链接时，送审之前打开表单说明。
 * - connect_0004：新建、存草稿之前用 ./present 的 draftSaveRefusal（rules 的 saveQuestDraftRefusal）：暂停时不打开、
 *   不存；已有上限那么多草稿时不新建。不发请求，在任务那一节说为什么。数据库说 suspended（期间被暂停了）时重读身份，
 *   资料那里显示原因，打开着的表单只读地留着（打过的字还看得到）；说 draft_limit 时用「Write a new quest」上方的同一句。
 * - 焦点：问题 → 问题清单；结果 → 那一节的状态行；确认 → 确认框；取消 → 打开它的按钮；「Show more」→ 第一条新的。
 */
import { useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/auth/supabase";
import {
  deleteQuest,
  fetchDailyCounts,
  fetchIdentity,
  fetchLimits,
  fetchMyQuests,
  insertQuestDraft,
  registerPublisher,
  submitQuest,
  updatePublisher,
  updateQuestDraft,
  withdrawQuest,
  type ConnectDailyNumbers,
  type ConnectSupabase,
  type PublisherRow,
  type QuestRow,
} from "@/lib/connect/cloud/client";
import { submitQuestRefusal, type CloudQuestContent, type CloudQuestContentField, type PublisherStatus } from "@/lib/connect/cloud/rules";
import { accountChanged } from "../same-account";
import { cloudLine } from "../text";
import { cloudToday } from "../today";
import { useIdentity, type IdentityState } from "../use-identity";
import {
  deleteProblemLine,
  done,
  draftProblems,
  draftSaveRefusal,
  emptyQuestForm,
  firstNewQuest,
  focusOn,
  FOCUS_IDS,
  freshPublisherOf,
  initialPublisherState,
  listOf,
  newDraftLine,
  PAGE_SIZE,
  problem,
  publisherProblemLine,
  readProblemLine,
  profileFieldId,
  profileFormOf,
  profileInputOf,
  profileProblemsOf,
  profileSaveResets,
  questActionId,
  questContentOf,
  questFormOf,
  questItemId,
  shownOf,
  statusForCheck,
  submitProblems,
  updateProblemLine,
  withQuest,
  writeProblemLine,
  type PublisherActions,
  type PublisherPageState,
} from "./present";
import { PublisherView } from "./publisher-view";

export default function PublisherPage() {
  const { identity, retry, refresh } = useIdentity();
  const key = identity.kind === "ready" ? identity.identity.accountId : identity.kind;
  return <PublisherArea key={key} identity={identity} onRetry={retry} refresh={refresh} />;
}

function PublisherArea({ identity, onRetry, refresh }: { identity: IdentityState; onRetry: () => void; refresh: () => void }) {
  const me = identity.kind === "ready" ? identity.identity : null;
  const accountId = me?.accountId ?? null;
  const publisher = me?.publisher ?? null;
  const hasPublisher = publisher !== null;
  const [state, setState] = useState<PublisherPageState>(initialPublisherState);
  const [request, setRequest] = useState(0);
  const busyRef = useRef(false);

  // 自己的任务、每天的上限、今天的计数：有发布者资料之后、挂载之后读。
  useEffect(() => {
    if (accountId === null || !hasPublisher) return;
    const sb = getSupabase();
    if (sb === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      const today = cloudToday();
      Promise.all([fetchMyQuests(sb, accountId), fetchLimits(sb), fetchDailyCounts(sb, today)]).then(
        ([quests, limits, counts]) => {
          if (!alive) return;
          const list = listOf(quests);
          setState((s) => ({
            ...s,
            today,
            quests: list.data,
            questsCapped: list.capped,
            limits: limits.ok ? limits.value : null,
            counts: counts.ok ? counts.value : null,
          }));
        },
        () => {
          if (alive) setState((s) => ({ ...s, today, quests: { status: "failed", code: "error" } }));
        },
      );
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [accountId, hasPublisher, request]);

  /** 安静地重读（列表在读到之前保持不变）。 */
  const reload = () => setRequest((n) => n + 1);

  /** 改状态并把焦点移到 target。 */
  const update = (change: (s: PublisherPageState) => Partial<PublisherPageState>, target?: string) =>
    setState((s) => ({ ...s, ...change(s), ...(target === undefined ? {} : { focus: focusOn(s.focus, target) }) }));

  /**
   * 一个写操作：一次只做一件；拿不到 Supabase（不应出现）时说「不知道做没做成」。
   * switched()：浏览器里登录的还是不是这个页面的账号（../same-account，审核 R2-1）。每个写请求之前、收到回答之后都问：
   * 换了人就停下——不用新的人的身份发上一个人的表单，回答也不显示（页面马上为新的人重新挂载）。
   */
  const run = (work: (sb: ConnectSupabase, switched: () => Promise<boolean>) => Promise<void>, failedTarget: string, failed: "profile" | "quest") => {
    if (busyRef.current || accountId === null) return;
    const startedFor = accountId;
    const sb = getSupabase();
    const fail = () =>
      update((): Partial<PublisherPageState> => {
        const notice = problem(writeProblemLine("error"));
        return failed === "profile" ? { profileNotice: notice } : { questNotice: notice };
      }, failedTarget);
    if (sb === null) {
      fail();
      return;
    }
    busyRef.current = true;
    update(() => ({ busy: true }));
    work(sb, () => accountChanged(sb, startedFor))
      .catch(() => {
        fail();
        reload();
      })
      .finally(() => {
        busyRef.current = false;
        update(() => ({ busy: false }));
      });
  };

  const findQuest = (questId: string): QuestRow | null =>
    state.quests.status === "ready" ? (state.quests.value.find((q) => q.id === questId) ?? null) : null;

  const saveQuest = (sb: ConnectSupabase, questId: string | null, content: CloudQuestContent) =>
    questId === null ? insertQuestDraft(sb, accountId ?? "", content) : updateQuestDraft(sb, questId, content);

  /** 重读自己现在的发布者资料（B2；undefined = 读不到）；状态和页面上的不同时，页面上的身份也重读。 */
  const freshPublisher = async (sb: ConnectSupabase): Promise<PublisherRow | null | undefined> => {
    const fresh = freshPublisherOf(await fetchIdentity(sb), accountId);
    if (fresh !== undefined && fresh?.status !== publisher?.status) refresh();
    return fresh;
  };

  /** 送审之前（B7）：今天的计数和自己的状态，重读；读不到的当作不知道。 */
  const freshSubmitFacts = async (sb: ConnectSupabase, today: string): Promise<{ counts: ConnectDailyNumbers | null; status: PublisherStatus | null }> => {
    const [counts, fresh] = await Promise.all([fetchDailyCounts(sb, today), freshPublisher(sb)]);
    const known = counts.ok ? counts.value : null;
    update(() => ({ today, counts: known }));
    return { counts: known, status: statusForCheck(fresh) };
  };

  const actions: PublisherActions = {
    retryData: () => {
      update(() => ({ quests: { status: "loading" } }));
      reload();
    },

    // ── 注册 ──
    signupChange: (field, value) =>
      update((s) => ({
        signup: { ...s.signup, form: { ...s.signup.form, [field]: value }, problems: s.signup.problems.filter((p) => p.field !== field) },
      })),
    signupSubmit: () => {
      const form = state.signup.form;
      const problems = profileProblemsOf(form);
      if (problems.length > 0) {
        update((s) => ({ signup: { ...s.signup, problems }, profileNotice: null }), FOCUS_IDS.signupProblems);
        return;
      }
      run(
        async (sb, switched) => {
          if (await switched()) return;
          const r = await registerPublisher(sb, profileInputOf(form));
          if (await switched()) return;
          if (r.ok) {
            update((s) => ({ signup: { ...s.signup, problems: [], done: true }, profileNotice: null }), FOCUS_IDS.signupStatus);
            refresh();
            return;
          }
          update(() => ({ profileNotice: problem(writeProblemLine(r.code)) }), FOCUS_IDS.signupStatus);
          // 已经注册过、或不知道做没做成：重读身份。
          if (r.code === "already_registered" || r.code === "error" || r.code === "bad_response") refresh();
        },
        FOCUS_IDS.signupStatus,
        "profile",
      );
    },

    // ── 资料 ──
    profileEdit: () => {
      if (publisher === null) return;
      update(
        () => ({ profile: { editing: true, form: profileFormOf(publisher), problems: [], confirmReset: false }, profileNotice: null }),
        profileFieldId("display_name"),
      );
    },
    profileChange: (field, value) =>
      update((s) => ({
        profile: {
          ...s.profile,
          form: { ...s.profile.form, [field]: value },
          problems: s.profile.problems.filter((p) => p.field !== field),
          confirmReset: false,
        },
      })),
    profileSave: () => {
      if (publisher === null) return;
      const form = state.profile.form;
      const problems = profileProblemsOf(form);
      if (problems.length > 0) {
        update((s) => ({ profile: { ...s.profile, problems, confirmReset: false }, profileNotice: null }), FOCUS_IDS.profileProblems);
        return;
      }
      saveProfile(false);
    },
    profileConfirmReset: () => saveProfile(true),
    profileConfirmCancel: () => update((s) => ({ profile: { ...s.profile, confirmReset: false } }), FOCUS_IDS.profileSave),
    profileCancel: () =>
      update((s) => ({ profile: { ...s.profile, editing: false, problems: [], confirmReset: false } }), FOCUS_IDS.profileEdit),

    // ── 写任务 ──
    questNew: () => {
      if (publisher === null) return;
      // connect_0004：暂停、或草稿已到上限：不打开表单（按钮本来是灰的），说为什么。
      const refusal = draftSaveRefusal(publisher.status, state.quests, null);
      if (refusal !== null) {
        update(() => ({ questNotice: problem(newDraftLine(refusal)) }), FOCUS_IDS.questStatus);
        return;
      }
      update(
        () => ({ editor: { questId: null, form: emptyQuestForm(), problems: [], heading: null }, confirm: null, questNotice: null }),
        FOCUS_IDS.questEditor,
      );
    },
    questEdit: (questId) => {
      const q = findQuest(questId);
      if (q === null) return;
      update(
        () => ({ editor: { questId, form: questFormOf(q), problems: [], heading: null }, confirm: null, questNotice: null }),
        FOCUS_IDS.questEditor,
      );
    },
    questChange: (field: CloudQuestContentField, value: string | boolean) =>
      update((s) =>
        s.editor === null
          ? {}
          : {
              editor: {
                ...s.editor,
                form: { ...s.editor.form, [field]: value },
                problems: s.editor.problems.filter((p) => p.field !== field),
              },
            },
      ),
    questClose: () =>
      update(
        () => ({ editor: null }),
        publisher !== null && draftSaveRefusal(publisher.status, state.quests, null) !== null ? FOCUS_IDS.questNewUnavailable : FOCUS_IDS.questNew,
      ),
    questSaveDraft: () => saveDraft(false),
    questSaveAndSubmit: () => saveDraft(true),

    // ── 列表里的操作 ──
    questSubmit: (questId) => {
      const q = findQuest(questId);
      if (q === null || publisher === null) return;
      run(
        async (sb, switched) => {
          const today = cloudToday();
          const facts = await freshSubmitFacts(sb, today);
          const refusal = submitQuestRefusal({
            publisherStatus: facts.status,
            quest: q,
            today,
            submittedToday: facts.counts?.questSubmissions ?? 0,
          });
          // T-1：缺的、过期的，和学生看不到的链接（存下时还没有这项检查的草稿）：打开表单逐项说明。
          if (refusal === null || refusal === "incomplete" || refusal === "deadline_passed") {
            const problems = submitProblems(q, today);
            if (problems.length > 0) {
              // 还缺什么：打开表单，逐项说明。
              update(
                () => ({ editor: { questId, form: questFormOf(q), problems, heading: "not_sent" }, confirm: null, questNotice: null }),
                FOCUS_IDS.questProblems,
              );
              return;
            }
          }
          if (refusal !== null) {
            update(() => ({ questNotice: problem(publisherProblemLine(refusal)) }), FOCUS_IDS.questStatus);
            return;
          }
          if (await switched()) return;
          const r = await submitQuest(sb, questId);
          if (await switched()) return;
          update(
            () => ({ questNotice: r.ok ? done(cloudLine("connect.cloud.publisher.done.submitted")) : problem(publisherProblemLine(r.code)) }),
            FOCUS_IDS.questStatus,
          );
          reload();
        },
        FOCUS_IDS.questStatus,
        "quest",
      );
    },
    askWithdraw: (questId) => update(() => ({ confirm: { kind: "withdraw", questId }, questNotice: null }), FOCUS_IDS.questConfirm),
    askDelete: (questId) => update(() => ({ confirm: { kind: "delete", questId }, questNotice: null }), FOCUS_IDS.questConfirm),
    confirmCancel: () => {
      const c = state.confirm;
      update(() => ({ confirm: null }), c === null ? undefined : questActionId(c.questId, c.kind));
    },
    confirmYes: () => {
      const c = state.confirm;
      if (c === null) return;
      run(
        async (sb, switched) => {
          if (await switched()) return;
          if (c.kind === "withdraw") {
            const r = await withdrawQuest(sb, c.questId);
            if (await switched()) return;
            update(
              () => ({
                confirm: null,
                questNotice: r.ok ? done(cloudLine("connect.cloud.publisher.done.withdrawn")) : problem(writeProblemLine(r.code)),
              }),
              FOCUS_IDS.questStatus,
            );
          } else {
            const r = await deleteQuest(sb, c.questId);
            if (await switched()) return;
            update(
              (s) => ({
                confirm: null,
                editor: r.ok && s.editor?.questId === c.questId ? null : s.editor,
                quests:
                  r.ok && s.quests.status === "ready"
                    ? { status: "ready", value: s.quests.value.filter((q) => q.id !== c.questId) }
                    : s.quests,
                questNotice: r.ok ? done(cloudLine("connect.cloud.publisher.done.deleted")) : problem(deleteProblemLine(r.code)),
              }),
              FOCUS_IDS.questStatus,
            );
          }
          reload();
        },
        FOCUS_IDS.questStatus,
        "quest",
      );
    },
    showMore: (status) => {
      const shown = shownOf(state.shown, status);
      const next = state.quests.status === "ready" ? firstNewQuest(state.quests.value, status, shown) : null;
      update((s) => ({ shown: { ...s.shown, [status]: shown + PAGE_SIZE } }), next === null ? undefined : questItemId(next.id));
    },
  };

  /**
   * 保存资料（confirmed：已经回答「也要保存」）。先重读自己现在的发布者资料（B2）：现在已核实、这次修改会退回未核实，
   * 而还没问过时，先在页面里问一次（决定 9）；保存之后说「退回未核实了」与否也按重读到的状态。读不到时不保存。
   */
  function saveProfile(confirmed: boolean) {
    if (publisher === null) return;
    const form = state.profile.form;
    run(
      async (sb, switched) => {
        const fresh = await freshPublisher(sb);
        if (fresh === undefined || fresh === null) {
          update(
            (s) => ({ profile: { ...s.profile, confirmReset: false }, profileNotice: problem(readProblemLine(fresh === null ? "not_found" : "error")) }),
            FOCUS_IDS.profileStatus,
          );
          return;
        }
        const resets = profileSaveResets(fresh, form);
        if (resets && !confirmed) {
          update((s) => ({ profile: { ...s.profile, problems: [], confirmReset: true }, profileNotice: null }), FOCUS_IDS.profileConfirm);
          return;
        }
        if (await switched()) return;
        const r = await updatePublisher(sb, profileInputOf(form));
        if (await switched()) return;
        if (r.ok) {
          update(
            (s) => ({
              profile: { ...s.profile, editing: false, problems: [], confirmReset: false },
              profileNotice: done(cloudLine(resets ? "connect.cloud.publisher.profile.saved_reset" : "connect.cloud.publisher.profile.saved")),
            }),
            FOCUS_IDS.profileStatus,
          );
        } else {
          update(
            (s) => ({ profile: { ...s.profile, confirmReset: false }, profileNotice: problem(publisherProblemLine(r.code)) }),
            FOCUS_IDS.profileStatus,
          );
        }
        // 资料或状态可能变了（或者不知道做没做成）：重读身份。
        refresh();
      },
      FOCUS_IDS.profileStatus,
      "profile",
    );
  }

  /** 存草稿（andSubmit：存好之后接着送审）。 */
  function saveDraft(andSubmit: boolean) {
    const editor = state.editor;
    if (editor === null || publisher === null) return;
    const today = cloudToday();
    const content = questContentOf(editor.form);
    // connect_0004：暂停时不能存（新建、修改都不行）；新建时草稿已到上限也不行。不发请求，表单留着。
    const guard = draftSaveRefusal(publisher.status, state.quests, editor.questId);
    if (guard !== null) {
      update(() => ({ questNotice: problem(publisherProblemLine(guard)) }), FOCUS_IDS.questStatus);
      return;
    }
    const blocking = draftProblems(content, today);
    if (blocking.length > 0) {
      update((s) => ({ editor: s.editor === null ? null : { ...s.editor, problems: blocking, heading: "not_saved" } }), FOCUS_IDS.questProblems);
      return;
    }
    run(
      async (sb, switched) => {
        if (await switched()) return;
        const saved = await saveQuest(sb, editor.questId, content);
        if (await switched()) return;
        if (!saved.ok) {
          const line = editor.questId === null ? publisherProblemLine(saved.code) : updateProblemLine(saved.code);
          update(() => ({ questNotice: problem(line) }), FOCUS_IDS.questStatus);
          // 期间被暂停了：重读身份（资料那里显示原因；表单留着，只读，打过的字还看得到）。
          if (saved.code === "suspended") refresh();
          reload();
          return;
        }
        const row = saved.value;
        const withRow = (s: PublisherPageState): Partial<PublisherPageState> => ({
          quests: s.quests.status === "ready" ? { status: "ready", value: withQuest(s.quests.value, row) } : s.quests,
        });
        if (!andSubmit) {
          update(
            (s) => ({
              ...withRow(s),
              editor: null,
              questNotice: done(cloudLine(editor.questId === null ? "connect.cloud.publisher.done.saved_new" : "connect.cloud.publisher.done.saved")),
            }),
            FOCUS_IDS.questStatus,
          );
          reload();
          return;
        }
        // 存好了；送审之前先把还缺的逐项说明（表单留着，已经是存下的草稿）。
        const problems = submitProblems(content, today);
        if (problems.length > 0) {
          update(
            (s) => ({ ...withRow(s), editor: { questId: row.id, form: editor.form, problems, heading: "saved_not_sent" } }),
            FOCUS_IDS.questProblems,
          );
          reload();
          return;
        }
        const facts = await freshSubmitFacts(sb, today);
        const refusal = submitQuestRefusal({
          publisherStatus: facts.status,
          quest: row,
          today,
          submittedToday: facts.counts?.questSubmissions ?? 0,
        });
        if (refusal === null && (await switched())) return;
        const sent = refusal === null ? await submitQuest(sb, row.id) : null;
        if (sent !== null && (await switched())) return;
        update(
          (s) => ({
            ...withRow(s),
            editor: null,
            questNotice:
              sent !== null && sent.ok
                ? done(cloudLine("connect.cloud.publisher.done.submitted"))
                : problem(
                    cloudLine("connect.cloud.publisher.done.saved_not_submitted"),
                    publisherProblemLine(refusal ?? (sent === null || sent.ok ? "error" : sent.code)),
                  ),
          }),
          FOCUS_IDS.questStatus,
        );
        reload();
      },
      FOCUS_IDS.questStatus,
      "quest",
    );
  }

  return <PublisherView identity={identity} onRetry={onRetry} state={state} actions={actions} />;
}
