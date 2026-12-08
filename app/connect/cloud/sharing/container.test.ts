/**
 * 真的容器（./sharing-page）的行为：用 ../quests/hook-harness 在 node 里跑它的 effect 和事件处理，读它交给
 * SharingView 的 props（不渲染界面）。审核 A 的 M3：这些测试跑页面自己的处理函数，不是另抄一份逻辑。
 *
 * lib/connect/cloud/client 整个换成下面的假函数（「服务器」是 h.server：存着的设置、邀请、屏蔽；每次调用都记下来，
 * 连同调用时浏览器里登录的是谁）。不用真的 client + fakeSupabase，因为 client 由另一位同时在改（分页）；
 * client 本身有它自己的测试。登录的是谁由 getSupabase() 给的 auth.getSession 回答（h.server.user）。
 *
 * - 决定 7 / L3：勾选只算这一次按「Save」（存好、被数据库拒绝、被页面拒绝、档案变了、「Try again」之后都清掉）。
 * - 决定 2 / L4：关掉分享时先 stopSharing 再保存；停止失败就不保存；停止了而保存没成时说清楚。
 * - 一次只做一件事：同一刻按两次只发一次。
 * - L2：换了登录的人就不发；回答到的时候换了人就不显示。
 * - M1：解除屏蔽按发布者问；问的时候的列表变了，「Yes, unblock」什么都不发。
 * - M2：再来时从存着的内容开始；开着分享却什么都没选，不发请求。
 * - L1：页面开着时审核人锁定了：总开关关上，之后的保存存「关着」。
 * - R2-5：保存前再读设置；分享在别处开了 / 停了、锁了：不保存，表单按存着的重做，说一句。页面自己做的改动不算「别处」。
 * - R2-4：词表没读到时，存着的、只有数据库词表才有的技能照样打勾，直接保存不丢。
 * - S2：数据库说年龄段不对（要大人确认 / 只有成年人能接受）时重读身份。
 * - L7：「Try again」后焦点在那一节的标题上。删除之后表单回到什么都没选。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockRow, ConnectClientError, MyInvitationRow, TalentSettingsRow } from '@/lib/connect/cloud/client';
import type { CloudTalentSettings } from '@/lib/connect/cloud/rules';
import type { ReadyIdentity } from '../access';
import { cloudErrorKey } from '../errors';
import { ME, STUDENT_13_17, STUDENT_18_PLUS } from '../fixtures';
import { newRuntime, runEffects, settle, stubWindow, type Runtime } from '../quests/hook-harness';
import { OTHER_PUBLISHER } from '../quests/fixtures';
import type { IdentityState } from '../use-identity';
import { blockRow, INVITATION_ID, invitationRow, profile, settingsRow } from './fixtures';
import { EMPTY_DRAFT, invitationAnchor } from './present';
import type { SharingActions, SharingData } from './sharing-view';

interface Call {
  fn: string;
  args: unknown[];
  /** Who the browser client was signed in as when the request was made. */
  asUser: string | null;
}
interface Server {
  user: string | null;
  settings: TalentSettingsRow | null;
  /** The row a first save creates. */
  blank: TalentSettingsRow;
  invitations: MyInvitationRow[];
  blocks: BlockRow[];
  /** A write answered with this refusal instead of doing its work. */
  answers: Partial<Record<string, { ok: false; code: ConnectClientError }>>;
  /** A read answered with this failure (each one once). */
  readFails: Partial<Record<string, ConnectClientError[]>>;
  /** A write waits for this before it is answered. */
  gates: Partial<Record<string, Promise<void>>>;
  calls: Call[];
}

const h = vi.hoisted(() => ({
  rt: null as unknown as Runtime,
  identity: { kind: 'loading' } as unknown,
  profile: null as unknown,
  sb: null as unknown,
  refreshes: 0,
  server: null as unknown as Server,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const { makeHooks } = await import('@/app/connect/cloud/quests/hook-harness');
  return { ...actual, ...makeHooks(() => h.rt) };
});
vi.mock('@/app/connect/cloud/use-identity', () => ({
  useIdentity: () => ({
    identity: h.identity,
    retry: () => {},
    refresh: () => {
      h.refreshes += 1;
    },
  }),
}));
// The containers take the client ./use-identity already loaded (../supabase-client; see its comment).
vi.mock('@/app/connect/cloud/supabase-client', () => ({ getSupabase: () => h.sb, loadSupabase: async () => h.sb }));
vi.mock('@/lib/store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/store')>()),
  loadProfile: () => h.profile,
}));
vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => true }));
vi.mock('@/app/connect/cloud/today', () => ({ cloudToday: () => '2026-12-07' }));
vi.mock('@/lib/connect/cloud/client', () => {
  const ok = <T>(value: T) => ({ ok: true as const, value });
  const record = (fn: string, args: unknown[]) => h.server.calls.push({ fn, args, asUser: h.server.user });
  const read = async <T>(fn: string, args: unknown[], value: () => T) => {
    record(fn, args);
    const code = h.server.readFails[fn]?.shift();
    if (code !== undefined) return { ok: false as const, code };
    return ok(value());
  };
  const write = async (fn: string, args: unknown[], effect: () => void = () => {}) => {
    record(fn, args);
    const gate = h.server.gates[fn];
    if (gate !== undefined) await gate;
    const answer = h.server.answers[fn];
    if (answer !== undefined) return answer;
    effect();
    return ok(null);
  };
  const setStatus = (from: string[], to: MyInvitationRow['status'], publisherId?: string) => {
    for (const r of h.server.invitations) {
      if (from.includes(r.status) && (publisherId === undefined || r.publisher_id === publisherId)) r.status = to;
    }
  };
  return {
    fetchVocabulary: () => read('fetchVocabulary', [], () => [] as string[]),
    fetchMyTalentSettings: () => read('fetchMyTalentSettings', [], () => (h.server.settings === null ? null : { ...h.server.settings })),
    fetchMyTalentCard: () => read('fetchMyTalentCard', [], () => null),
    fetchMyInvitations: () => read('fetchMyInvitations', [], () => h.server.invitations.map((r) => ({ ...r }))),
    fetchMyBlocks: () => read('fetchMyBlocks', [], () => h.server.blocks.map((b) => ({ ...b }))),
    fetchMyReports: (_sb: unknown, accountId: string) => read('fetchMyReports', [accountId], () => []),
    fetchDailyCounts: (_sb: unknown, day: string) => read('fetchDailyCounts', [day], () => ({ questSubmissions: 0, invitations: 0, reports: 0 })),
    stopSharing: () =>
      write('stopSharing', [], () => {
        if (h.server.settings !== null) h.server.settings = { ...h.server.settings, sharing_on: false };
        setStatus(['pending'], 'declined');
      }),
    saveTalentSettings: (_sb: unknown, settings: CloudTalentSettings, confirmedWithAdult: boolean) =>
      write('saveTalentSettings', [settings, confirmedWithAdult], () => {
        h.server.settings = { ...(h.server.settings ?? h.server.blank), ...settings };
      }),
    deleteTalentSettings: () =>
      write('deleteTalentSettings', [], () => {
        h.server.settings = null;
        setStatus(['pending', 'accepted'], 'declined');
      }),
    respondInvitation: (_sb: unknown, invitationId: string, action: 'accept' | 'decline' | 'block') =>
      write('respondInvitation', [invitationId, action], () => {
        const row = h.server.invitations.find((r) => r.id === invitationId);
        if (row === undefined) return;
        if (action === 'accept') row.status = 'accepted';
        if (action === 'decline') row.status = 'declined';
        if (action === 'block') {
          setStatus(['pending', 'accepted'], 'blocked', row.publisher_id);
          // Newest block first, as fetchMyBlocks reads them.
          h.server.blocks.unshift({ publisher_id: row.publisher_id, publisher_name: row.publisher_name, created_at: '2026-12-07T09:00:00+00:00' });
        }
      }),
    unblockPublisher: (_sb: unknown, publisherId: string) =>
      write('unblockPublisher', [publisherId], () => {
        h.server.blocks = h.server.blocks.filter((b) => b.publisher_id !== publisherId);
        setStatus(['blocked'], 'declined', publisherId);
      }),
    fileReport: (_sb: unknown, input: unknown) => write('fileReport', [input]),
  };
});

const { default: SharingPage } = await import('./sharing-page');

interface View {
  identity: IdentityState;
  data: SharingData;
  actions: SharingActions;
}

let rt: Runtime;

/** One render of the container (SharingPage → <SharingArea key/> → <SharingView/>), then its effects. */
function render(): View {
  rt.i = 0;
  const page = SharingPage() as unknown as { type: (props: unknown) => { props: View }; props: unknown };
  const view = page.type(page.props).props;
  runEffects(rt);
  return view;
}

/** Let the handlers and the reads finish, render, let the re-reads finish, render. */
async function after(): Promise<View> {
  await settle(rt);
  render();
  await settle(rt);
  return render();
}

async function load(identity: ReadyIdentity): Promise<View> {
  h.identity = { kind: 'ready', identity };
  render();
  return after();
}

const WRITES = ['stopSharing', 'saveTalentSettings', 'deleteTalentSettings', 'respondInvitation', 'unblockPublisher', 'fileReport'];
const sent = (fn: string) => h.server.calls.filter((c) => c.fn === fn);
const writes = () => h.server.calls.filter((c) => WRITES.includes(c.fn)).map((c) => c.fn);
const savedSettings = (k: number) => sent('saveTalentSettings')[k].args[0] as CloudTalentSettings;

/** The write waits until the returned function is called. */
function hold(fn: string): () => void {
  let release = () => {};
  h.server.gates[fn] = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => release();
}

const PUBLISHER_Y = '00000000-0000-4000-8000-0000000000c9';
const INVITATION_Y = '00000000-0000-4000-8000-00000000f0c9';
const SOMEONE_ELSE = '00000000-0000-4000-8000-0000000000e9';

beforeEach(() => {
  rt = newRuntime();
  h.rt = rt;
  h.identity = { kind: 'loading' };
  h.profile = profile();
  h.refreshes = 0;
  h.server = {
    user: ME,
    settings: null,
    blank: settingsRow({ sharing_on: false, share_skills: false, skills: [] }),
    invitations: [],
    blocks: [],
    answers: {},
    readFails: {},
    gates: {},
    calls: [],
  };
  h.sb = {
    auth: {
      getSession: async () => ({ data: { session: h.server.user === null ? null : { user: { id: h.server.user } } }, error: null }),
    },
  };
  vi.stubGlobal('window', stubWindow(() => h.rt));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the page reads what it shows', () => {
  it('after mount: settings, card, words, invitations, blocks, reports and today\'s count, all as this account', async () => {
    h.server.settings = settingsRow();
    h.server.invitations = [invitationRow()];
    h.server.blocks = [blockRow()];
    const v = await load(STUDENT_18_PLUS);
    expect(v.data.share).toMatchObject({ kind: 'ready', value: { settings: { sharing_on: true } } });
    expect(v.data.invitations).toMatchObject({ kind: 'ready', value: [{ id: INVITATION_ID }] });
    expect(v.data.blocks).toMatchObject({ kind: 'ready', value: [{ publisher_id: OTHER_PUBLISHER }] });
    expect(v.data.today).toBe('2026-12-07');
    expect(writes()).toEqual([]);
    expect(h.server.calls.every((c) => c.asUser === ME)).toBe(true);
  });
});

describe('decision 7 and L3: the tick counts for one press of Save only (13–17)', () => {
  async function ticked(): Promise<View> {
    const v = await load(STUDENT_13_17);
    v.actions.draft.sharingOn(true);
    v.actions.draft.skill('Python', true);
    v.actions.draft.confirmed(true);
    const now = render();
    expect(now.data.draft.confirmed).toBe(true);
    return now;
  }

  it('cleared after a save that worked; the next save without a new tick is refused before any request', async () => {
    let v = await ticked();
    v.actions.draft.save();
    v = await after();
    expect(sent('saveTalentSettings')).toHaveLength(1);
    expect(sent('saveTalentSettings')[0].args[1]).toBe(true);
    expect(v.data.notice).toMatchObject({ anchor: 'share-form', tone: 'done', line: { key: 'connect.cloud.sharing.form.saved_on' } });
    expect(v.data.draft.confirmed).toBe(false);
    v.actions.draft.save();
    v = await after();
    expect(sent('saveTalentSettings')).toHaveLength(1);
    expect(v.data.saveProblem?.key).toBe('connect.cloud.error.adult_confirmation_required');
  });

  it('cleared after a save the database refused', async () => {
    h.server.answers.saveTalentSettings = { ok: false, code: 'invalid_input' };
    let v = await ticked();
    v.actions.draft.save();
    v = await after();
    expect(sent('saveTalentSettings')).toHaveLength(1);
    expect(v.data.saveProblem?.key).toBe(cloudErrorKey('invalid_input', 'write'));
    expect(v.data.draft.confirmed).toBe(false);
  });

  it('cleared when the page itself refuses (sharing on, nothing chosen)', async () => {
    let v = await ticked();
    v.actions.draft.skill('Python', false);
    v = render();
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual([]);
    expect(v.data.saveProblem?.key).toBe('connect.cloud.sharing.form.nothing_chosen');
    expect(v.data.draft.confirmed).toBe(false);
  });

  it('L3: cleared when the profile on this device changed; saving again needs a new tick', async () => {
    let v = await ticked();
    v.actions.draft.shareInterests(true);
    v = render();
    h.profile = profile({ interests: ['Robotics', 'biology', 'chemistry'] });
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual([]);
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.profile_changed');
    expect(v.data.draft.confirmed).toBe(false);
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual([]);
    expect(v.data.saveProblem?.key).toBe('connect.cloud.error.adult_confirmation_required');
  });

  it('L3: cleared by "Try again" on the sharing section', async () => {
    let v = await ticked();
    v.actions.reloadShare();
    v = await after();
    expect(v.data.share.kind).toBe('ready');
    expect(v.data.draft.confirmed).toBe(false);
    expect(v.data.draft.skills).toEqual(['Python']);
  });
});

describe('decision 2 and L4: turning sharing off', () => {
  async function turningOff(): Promise<View> {
    h.server.settings = settingsRow();
    h.server.invitations = [invitationRow()];
    const v = await load(STUDENT_18_PLUS);
    v.actions.draft.sharingOn(false);
    return render();
  }

  it('stops sharing first (pending invitations declined), then saves sharing_on false; the invitations are read again', async () => {
    let v = await turningOff();
    const readsBefore = sent('fetchMyInvitations').length;
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['stopSharing', 'saveTalentSettings']);
    expect(savedSettings(0).sharing_on).toBe(false);
    expect(v.data.notice).toMatchObject({ anchor: 'share-form', tone: 'done', line: { key: 'connect.cloud.sharing.form.saved_stopped' } });
    expect(sent('fetchMyInvitations').length).toBeGreaterThan(readsBefore);
    expect(v.data.invitations).toMatchObject({ kind: 'ready', value: [{ status: 'declined' }] });
  });

  it('stop refused: nothing is saved, the problem is shown next to Save', async () => {
    h.server.answers.stopSharing = { ok: false, code: 'error' };
    let v = await turningOff();
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['stopSharing']);
    expect(v.data.saveProblem?.key).toBe(cloudErrorKey('error', 'write'));
    expect(v.data.focus?.id).toBe('share-form-problem');
  });

  it('L4: stopped, then the save was refused: says sharing was stopped and the rest was not saved, and why', async () => {
    h.server.answers.saveTalentSettings = { ok: false, code: 'invalid_input' };
    let v = await turningOff();
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['stopSharing', 'saveTalentSettings']);
    expect(v.data.notice).toMatchObject({ anchor: 'share-form', tone: 'problem', line: { key: 'connect.cloud.sharing.form.stopped_not_saved' } });
    expect(v.data.saveProblem?.key).toBe(cloudErrorKey('invalid_input', 'write'));
    expect(v.data.focus?.id).toBe('share-form-notice');
    expect(v.data.invitations).toMatchObject({ kind: 'ready', value: [{ status: 'declined' }] });
  });

  it('L4: stopped, then no clear answer to the save: says sharing was stopped and the rest may not be saved', async () => {
    h.server.answers.saveTalentSettings = { ok: false, code: 'error' };
    let v = await turningOff();
    v.actions.draft.save();
    v = await after();
    expect(v.data.notice).toMatchObject({ anchor: 'share-form', tone: 'problem', line: { key: 'connect.cloud.sharing.form.stopped_save_unclear' } });
    expect(v.data.saveProblem).toBeNull();
    expect(v.data.focus?.id).toBe('share-form-notice');
  });
});

describe('one action at a time', () => {
  it('two presses of Save in the same moment send one save; two presses of Stop send one stop', async () => {
    h.server.settings = settingsRow();
    let v = await load(STUDENT_18_PLUS);
    v.actions.draft.save();
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['saveTalentSettings']);
    v.actions.stop();
    v.actions.stop();
    await after();
    expect(writes()).toEqual(['saveTalentSettings', 'stopSharing']);
  });
});

describe('L2: an action started for one account is never sent, or shown, for another', () => {
  it('signed in as someone else before pressing: save, stop, delete, respond, unblock and report send nothing', async () => {
    h.server.settings = settingsRow();
    h.server.invitations = [invitationRow()];
    h.server.blocks = [blockRow()];
    let v = await load(STUDENT_18_PLUS);
    v.actions.askUnblock(OTHER_PUBLISHER);
    v.actions.report.open({ kind: 'invitation', id: INVITATION_ID, anchor: invitationAnchor(INVITATION_ID), own: false });
    v = render();
    v.actions.report.reason('spam');
    v = render();
    h.server.user = SOMEONE_ELSE;
    for (const press of [
      () => v.actions.draft.save(),
      () => v.actions.stop(),
      () => v.actions.confirmDelete(),
      () => v.actions.respond(INVITATION_ID, 'decline'),
      () => v.actions.confirmUnblock(),
      () => v.actions.report.submit(),
    ]) {
      press();
      v = await after();
      expect(v.data.busy).toBe(false);
    }
    expect(writes()).toEqual([]);
    expect(v.data.notice).toBeNull();
  });

  it('the account changes while "stop, then save" is in flight: the save is not sent', async () => {
    h.server.settings = settingsRow();
    const release = hold('stopSharing');
    let v = await load(STUDENT_18_PLUS);
    v.actions.draft.sharingOn(false);
    v = render();
    v.actions.draft.save();
    await settle(rt, 2);
    expect(writes()).toEqual(['stopSharing']);
    h.server.user = SOMEONE_ELSE;
    release();
    v = await after();
    expect(writes()).toEqual(['stopSharing']);
    expect(h.server.calls.filter((c) => WRITES.includes(c.fn)).every((c) => c.asUser === ME)).toBe(true);
    expect(v.data.notice).toBeNull();
  });

  it('the account changes before the answer arrives: the answer is not shown', async () => {
    h.server.settings = settingsRow();
    const release = hold('saveTalentSettings');
    let v = await load(STUDENT_18_PLUS);
    v.actions.draft.save();
    await settle(rt, 2);
    expect(writes()).toEqual(['saveTalentSettings']);
    h.server.user = SOMEONE_ELSE;
    release();
    v = await after();
    expect(v.data.notice).toBeNull();
    expect(v.data.saveProblem).toBeNull();
  });
});

describe('M1: unblocking is asked about one publisher', () => {
  it('asked about X, then the list changed (Y blocked from the inbox): "Yes, unblock" sends nothing and the question is gone', async () => {
    h.server.settings = settingsRow();
    h.server.blocks = [blockRow()];
    h.server.invitations = [invitationRow({ id: INVITATION_Y, publisher_id: PUBLISHER_Y, publisher_name: 'Y Org' })];
    let v = await load(STUDENT_13_17);
    v.actions.askUnblock(OTHER_PUBLISHER);
    v = render();
    expect(v.data.unblocking).toEqual({ publisherId: OTHER_PUBLISHER, list: OTHER_PUBLISHER });
    expect(v.data.focus?.id).toBe('block-0-question');
    v.actions.respond(INVITATION_Y, 'block');
    v = await after();
    expect(v.data.blocks).toMatchObject({ kind: 'ready', value: [{ publisher_id: PUBLISHER_Y }, { publisher_id: OTHER_PUBLISHER }] });
    v.actions.confirmUnblock();
    v = await after();
    expect(sent('unblockPublisher')).toEqual([]);
    expect(v.data.unblocking).toBeNull();
  });

  it('asked and confirmed on the same list: exactly that publisher is unblocked', async () => {
    h.server.settings = settingsRow();
    h.server.blocks = [blockRow({ publisher_id: PUBLISHER_Y, publisher_name: null }), blockRow()];
    let v = await load(STUDENT_13_17);
    v.actions.askUnblock(OTHER_PUBLISHER);
    v = render();
    expect(v.data.focus?.id).toBe('block-1-question');
    v.actions.confirmUnblock();
    v = await after();
    expect(sent('unblockPublisher').map((c) => c.args)).toEqual([[OTHER_PUBLISHER]]);
    expect(v.data.unblocking).toBeNull();
    expect(v.data.notice).toMatchObject({ anchor: 'blocked-publishers', tone: 'done', line: { key: 'connect.cloud.sharing.blocks.done' } });
    expect(v.data.blocks).toMatchObject({ kind: 'ready', value: [{ publisher_id: PUBLISHER_Y }] });
  });

  it('Cancel puts the focus back on that publisher\'s Unblock button', async () => {
    h.server.blocks = [blockRow({ publisher_id: PUBLISHER_Y, publisher_name: null }), blockRow()];
    let v = await load(STUDENT_13_17);
    v.actions.askUnblock(OTHER_PUBLISHER);
    v = render();
    v.actions.cancelUnblock();
    v = render();
    expect(v.data.unblocking).toBeNull();
    expect(v.data.focus?.id).toBe('block-1-unblock');
  });
});

describe('M2: a return visit starts from what is stored', () => {
  it('the form starts from the stored choices; Save without changes keeps the card as it is', async () => {
    h.server.settings = settingsRow({ share_interests: true, interests: ['robotics', 'biology'] });
    let v = await load(STUDENT_18_PLUS);
    expect(v.data.draft).toEqual({ sharingOn: true, skills: ['Python'], shareInterests: true, evidenceIds: [], note: '', confirmed: false });
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['saveTalentSettings']);
    expect(savedSettings(0)).toMatchObject({
      sharing_on: true,
      share_skills: true,
      skills: [{ name: 'python', level: 'intermediate' }],
      share_interests: true,
      interests: ['robotics', 'biology'],
      share_evidence: false,
      evidence: [],
    });
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_on');
  });

  it('sharing on but nothing chosen (stored items no longer in the profile): refused before any request', async () => {
    h.server.settings = settingsRow({ skills: [{ name: 'chemistry', level: 'advanced' }] });
    let v = await load(STUDENT_18_PLUS);
    expect(v.data.draft).toMatchObject({ sharingOn: true, skills: [], shareInterests: false });
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual([]);
    expect(v.data.saveProblem?.key).toBe('connect.cloud.sharing.form.nothing_chosen');
    expect(v.data.focus?.id).toBe('share-form-problem');
  });
});

describe('L1: a reviewer lock that arrives while the page is open', () => {
  it('read again after another action: the switch goes off, and the next Save stores "off" instead of being refused forever', async () => {
    h.server.settings = settingsRow();
    h.server.invitations = [invitationRow()];
    let v = await load(STUDENT_18_PLUS);
    expect(v.data.draft.sharingOn).toBe(true);
    h.server.settings = settingsRow({ sharing_on: false, locked_by_review: true });
    // The database refuses an answer because of the lock: the page reads its settings again.
    h.server.answers.respondInvitation = { ok: false, code: 'sharing_locked' };
    v.actions.respond(INVITATION_ID, 'decline');
    v = await after();
    expect(v.data.share).toMatchObject({ kind: 'ready', value: { settings: { locked_by_review: true } } });
    expect(v.data.draft.sharingOn).toBe(false);
    v.actions.draft.skill('Data Analysis', true);
    v = render();
    v.actions.draft.save();
    v = await after();
    expect(sent('saveTalentSettings')).toHaveLength(1);
    expect(savedSettings(0).sharing_on).toBe(false);
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_off');
  });

  it('noticed only when Save reads the settings again (R2-5): nothing saved, the switch goes off; the next Save stores "off"', async () => {
    h.server.settings = settingsRow();
    let v = await load(STUDENT_18_PLUS);
    expect(v.data.draft.sharingOn).toBe(true);
    h.server.settings = settingsRow({ sharing_on: false, locked_by_review: true });
    v.actions.draft.skill('Data Analysis', true);
    v = render();
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual([]);
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.changed_elsewhere');
    expect(v.data.share).toMatchObject({ kind: 'ready', value: { settings: { locked_by_review: true } } });
    expect(v.data.draft.sharingOn).toBe(false);
    v.actions.draft.save();
    v = await after();
    expect(sent('saveTalentSettings')).toHaveLength(1);
    expect(savedSettings(0).sharing_on).toBe(false);
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_off');
  });
});

describe('R2-5: Save reads the stored settings again; sharing changed elsewhere is not undone by a stale switch', () => {
  it('stopped in another tab: nothing is saved, the form is rebuilt from what is stored, with one sentence', async () => {
    h.server.settings = settingsRow();
    h.server.invitations = [invitationRow()];
    let v = await load(STUDENT_18_PLUS);
    expect(v.data.draft.sharingOn).toBe(true);
    // Another tab: "Stop sharing".
    h.server.settings = settingsRow({ sharing_on: false });
    const readsBefore = sent('fetchMyTalentSettings').length;
    v.actions.draft.note('Weekends work best.');
    v = render();
    v.actions.draft.save();
    v = await after();
    expect(sent('fetchMyTalentSettings').length).toBeGreaterThan(readsBefore);
    expect(writes()).toEqual([]);
    expect(v.data.notice).toEqual({ anchor: 'share-form', tone: 'problem', line: { key: 'connect.cloud.sharing.form.changed_elsewhere', values: {} } });
    expect(v.data.focus?.id).toBe('share-form-notice');
    expect(v.data.busy).toBe(false);
    expect(v.data.draft).toEqual({ ...EMPTY_DRAFT, sharingOn: false, skills: ['Python'] });
    expect(v.data.share).toMatchObject({ kind: 'ready', value: { settings: { sharing_on: false } } });

    // Saving again stores what the form shows now: sharing stays off.
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['saveTalentSettings']);
    expect(savedSettings(0).sharing_on).toBe(false);
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_off');
  });

  it('turned on in another tab: a form that still shows "off" saves nothing either', async () => {
    h.server.settings = settingsRow({ sharing_on: false });
    let v = await load(STUDENT_18_PLUS);
    expect(v.data.draft.sharingOn).toBe(false);
    h.server.settings = settingsRow({ sharing_on: true });
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual([]);
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.changed_elsewhere');
    expect(v.data.draft.sharingOn).toBe(true);
  });

  it('the settings cannot be read again: nothing is saved, the problem is shown next to Save', async () => {
    h.server.settings = settingsRow();
    let v = await load(STUDENT_18_PLUS);
    h.server.readFails.fetchMyTalentSettings = ['error'];
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual([]);
    expect(v.data.saveProblem?.key).toBe(cloudErrorKey('error'));
    expect(v.data.focus?.id).toBe('share-form-problem');
    expect(v.data.busy).toBe(false);
  });

  it('the page\'s own changes are not "elsewhere": save then save again, Stop then Save, Delete then Save', async () => {
    h.server.settings = settingsRow({ sharing_on: false });
    let v = await load(STUDENT_18_PLUS);
    v.actions.draft.sharingOn(true);
    v = render();
    v.actions.draft.save();
    v = await after();
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_on');
    v.actions.draft.shareInterests(true);
    v = render();
    v.actions.draft.save();
    v = await after();
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_on');
    expect(writes()).toEqual(['saveTalentSettings', 'saveTalentSettings']);

    v.actions.stop();
    v = await after();
    expect(v.data.draft.sharingOn).toBe(false);
    v.actions.draft.save();
    v = await after();
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_off');
    expect(writes()).toEqual(['saveTalentSettings', 'saveTalentSettings', 'stopSharing', 'saveTalentSettings']);

    // Turned on and saved again, then deleted: the form is empty and "off", like what is stored.
    v.actions.draft.sharingOn(true);
    v = render();
    v.actions.draft.save();
    v = await after();
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_on');
    v.actions.confirmDelete();
    v = await after();
    v.actions.draft.save();
    v = await after();
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_off');
    expect(writes()).toEqual([
      'saveTalentSettings',
      'saveTalentSettings',
      'stopSharing',
      'saveTalentSettings',
      'saveTalentSettings',
      'deleteTalentSettings',
      'saveTalentSettings',
    ]);
  });

  it('whether to stop first is decided on the row read at Save, not on an older read shown on the page', async () => {
    h.server.settings = settingsRow();
    h.server.invitations = [invitationRow()];
    let v = await load(STUDENT_18_PLUS);
    v.actions.draft.sharingOn(false);
    v = render();
    // Read while another tab had stopped sharing; then that tab turned it on again.
    h.server.settings = settingsRow({ sharing_on: false });
    v.actions.reloadShare();
    v = await after();
    expect(v.data.share).toMatchObject({ kind: 'ready', value: { settings: { sharing_on: false } } });
    h.server.settings = settingsRow();
    h.server.invitations = [invitationRow()];
    v.actions.draft.save();
    v = await after();
    // Stored "on", as when the form was made: turning it off stops sharing first (pending invitations declined).
    expect(writes()).toEqual(['stopSharing', 'saveTalentSettings']);
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_stopped');
  });

  it('stop first, then the save fails: sharing is off as stored, so the next Save is not "changed elsewhere"', async () => {
    h.server.settings = settingsRow();
    h.server.answers.saveTalentSettings = { ok: false, code: 'invalid_input' };
    let v = await load(STUDENT_18_PLUS);
    v.actions.draft.sharingOn(false);
    v = render();
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['stopSharing', 'saveTalentSettings']);
    delete h.server.answers.saveTalentSettings;
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['stopSharing', 'saveTalentSettings', 'saveTalentSettings']);
    expect(v.data.notice?.line.key).toBe('connect.cloud.sharing.form.saved_off');
  });
});

describe('R2-4: the word list cannot be read, so the bundled one is used', () => {
  it('a stored skill only the database list knows stays ticked, and a plain Save keeps it; the notice stays', async () => {
    // Saved earlier, when the database list (newer than the bundled one) had this word.
    h.server.settings = settingsRow({ skills: [{ name: 'python', level: 'intermediate' }, { name: 'underwater_basket_weaving', level: 'advanced' }] });
    let v = await load(STUDENT_18_PLUS);
    expect(v.data.share).toMatchObject({ kind: 'ready', value: { vocabulary: { fromDatabase: false } } });
    expect(v.data.draft.skills).toEqual(['Python', 'Underwater Basket Weaving']);
    v.actions.draft.save();
    v = await after();
    expect(writes()).toEqual(['saveTalentSettings']);
    expect(savedSettings(0).skills).toEqual([
      { name: 'python', level: 'intermediate' },
      { name: 'underwater_basket_weaving', level: 'advanced' },
    ]);
  });
});

describe('S2: the database says the age band is not what the page thinks', () => {
  it('a save answered "adult confirmation required" re-reads the identity', async () => {
    h.server.settings = settingsRow();
    h.server.answers.saveTalentSettings = { ok: false, code: 'adult_confirmation_required' };
    const v = await load(STUDENT_18_PLUS);
    v.actions.draft.save();
    await after();
    expect(h.refreshes).toBe(1);
  });

  it('an accept answered "adults only" re-reads the identity; other refusals do not', async () => {
    h.server.invitations = [invitationRow()];
    h.server.answers.respondInvitation = { ok: false, code: 'adults_only_accept' };
    let v = await load(STUDENT_18_PLUS);
    v.actions.respond(INVITATION_ID, 'accept');
    v = await after();
    expect(h.refreshes).toBe(1);
    h.server.answers.respondInvitation = { ok: false, code: 'not_found' };
    v.actions.respond(INVITATION_ID, 'accept');
    await after();
    expect(h.refreshes).toBe(1);
  });
});

describe('L7: "Try again" moves the focus to the heading of that section', () => {
  it('the four sections', async () => {
    let v = await load(STUDENT_18_PLUS);
    const cases = [
      ['reloadShare', 'sharing-now-heading', 'share'],
      ['reloadInvitations', 'invitations-heading', 'invitations'],
      ['reloadBlocks', 'blocked-publishers-heading', 'blocks'],
      ['reloadReports', 'your-reports-heading', 'reports'],
    ] as const;
    for (const [action, heading, section] of cases) {
      v.actions[action]();
      v = render();
      expect(v.data.focus?.id, action).toBe(heading);
      expect(v.data[section].kind, action).toBe('loading');
      v = await after();
      expect(v.data[section].kind, action).toBe('ready');
    }
  });
});

describe('delete what I shared', () => {
  it('after deleting, the form is empty again, as stored', async () => {
    h.server.settings = settingsRow();
    let v = await load(STUDENT_18_PLUS);
    expect(v.data.draft.skills).toEqual(['Python']);
    v.actions.askDelete();
    v = render();
    expect(v.data.askingDelete).toBe(true);
    v.actions.confirmDelete();
    v = await after();
    expect(writes()).toEqual(['deleteTalentSettings']);
    expect(v.data.draft).toEqual(EMPTY_DRAFT);
    expect(v.data.askingDelete).toBe(false);
    expect(v.data.notice).toMatchObject({ anchor: 'sharing-now', tone: 'done', line: { key: 'connect.cloud.sharing.delete.done' } });
    expect(v.data.share).toMatchObject({ kind: 'ready', value: { settings: null } });
  });
});
