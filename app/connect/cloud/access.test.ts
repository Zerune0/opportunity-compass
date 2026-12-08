/**
 * 纯函数：谁可以用哪个页面（./access）、「你在 Connect 里是谁」、首页的链接、错误代码的句子（./errors）、
 * 身份的状态（./use-identity 的 identityStateOf）、「今天」（./today）。
 */
import { describe, expect, it } from 'vitest';
import type { ConnectClientError, ConnectIdentity, ConnectResult } from '@/lib/connect/cloud/client';
import { CONNECT_ERROR_CODES } from '@/lib/connect/cloud/rules';
import {
  allowedRoutes,
  canSignUpAsPublisher,
  CLOUD_NAV_KEYS,
  CLOUD_PATHS,
  CLOUD_ROUTES,
  hubEntries,
  mayUse,
  roleOf,
  whoLines,
  type CloudRoute,
} from './access';
import { CLOUD_ERROR_KEYS, cloudErrorKey } from './errors';
import {
  ALL_READY,
  ME,
  PUBLISHER_SUSPENDED,
  PUBLISHER_UNVERIFIED,
  PUBLISHER_VERIFIED,
  publisherRow,
  REVIEWER,
  STUDENT_13_17,
  STUDENT_18_PLUS,
} from './fixtures';
import { CONNECT_CLOUD_MESSAGES } from './messages';
import { formatCloudMessage, sayLine } from './text';
import { cloudToday } from './today';
import { identityStateOf, type LoadedIdentity } from './use-identity';

const say = (line: Parameters<typeof sayLine>[1]) => sayLine(formatCloudMessage, line);
const FSI = '⁨';
const PDI = '⁩';

describe('who may use which page', () => {
  const table: [string, CloudRoute[]][] = [
    ['STUDENT_13_17', ['hub', 'quests', 'sharing']],
    ['STUDENT_18_PLUS', ['hub', 'quests', 'sharing', 'publisher']],
    ['ORGANIZER_ADULT', ['hub', 'quests', 'sharing', 'publisher']],
    ['PUBLISHER_UNVERIFIED', ['hub', 'quests', 'sharing', 'publisher']],
    ['PUBLISHER_VERIFIED', ['hub', 'quests', 'sharing', 'publisher', 'talent']],
    ['PUBLISHER_SUSPENDED', ['hub', 'quests', 'sharing', 'publisher']],
    ['PUBLISHER_13_17', ['hub', 'quests', 'sharing', 'publisher']],
    ['REVIEWER', ['hub', 'quests', 'sharing', 'review']],
    ['REVIEWER_ROLE_ONLY', ['hub', 'quests', 'sharing']],
    ['REVIEWER_ROLE_PUBLISHER', ['hub', 'quests', 'sharing', 'publisher', 'talent']],
  ];

  it('every fixture is in the table', () => {
    expect(table.map(([name]) => name).sort()).toEqual(Object.keys(ALL_READY).sort());
  });

  for (const [name, routes] of table) {
    it(`${name}: ${routes.join(', ')}`, () => {
      const me = ALL_READY[name];
      expect(allowedRoutes(me)).toEqual(routes);
      for (const r of CLOUD_ROUTES) expect(mayUse(me, r), r).toBe(routes.includes(r));
    });
  }

  it('the routes and their paths, in nav order; every route has a nav name', () => {
    expect(CLOUD_ROUTES).toEqual(['hub', 'quests', 'sharing', 'publisher', 'talent', 'review']);
    expect(Object.values(CLOUD_PATHS)).toEqual([
      '/connect/cloud',
      '/connect/cloud/quests',
      '/connect/cloud/sharing',
      '/connect/cloud/publisher',
      '/connect/cloud/talent',
      '/connect/cloud/review',
    ]);
    for (const r of CLOUD_ROUTES) expect(CONNECT_CLOUD_MESSAGES[CLOUD_NAV_KEYS[r]]).toBeTruthy();
  });

  it('only an adult who is neither a publisher nor a reviewer (and has no reviewer role) can sign up as a publisher', () => {
    const can = Object.entries(ALL_READY)
      .filter(([, me]) => canSignUpAsPublisher(me))
      .map(([name]) => name)
      .sort();
    expect(can).toEqual(['ORGANIZER_ADULT', 'STUDENT_18_PLUS']);
  });

  it('allowing facts count only when they are true; the age band counts as adult only when it is 18_plus', () => {
    // activePublisher true but no publisher row (should not happen): talent is allowed by the database's own answer.
    expect(mayUse({ ...STUDENT_18_PLUS, activePublisher: true }, 'talent')).toBe(true);
    expect(mayUse({ ...PUBLISHER_VERIFIED, activePublisher: false }, 'talent')).toBe(false);
    expect(mayUse({ ...STUDENT_18_PLUS, reviewer: false }, 'review')).toBe(false);
    const odd = { ...STUDENT_18_PLUS, account: { ageBand: 'adult', roles: ['student'] } } as unknown as typeof STUDENT_18_PLUS;
    expect(roleOf(odd)).toBe('student_13_17');
    expect(canSignUpAsPublisher(odd)).toBe(false);
  });
});

describe('who you are in Connect', () => {
  it('one plain sentence per kind of account; a publisher also gets its status in plain words', () => {
    expect(whoLines(STUDENT_13_17).map(say)).toEqual(['You are using Connect as a student aged 13 to 17.']);
    expect(whoLines(STUDENT_18_PLUS).map(say)).toEqual(['You are using Connect as a student aged 18 or over.']);
    expect(whoLines(REVIEWER).map(say)).toEqual(['You are using Connect as a reviewer.']);
    const name = `${FSI}Riverside Robotics Club${PDI}`;
    expect(whoLines(PUBLISHER_UNVERIFIED).map(say)).toEqual([
      `You are using Connect as the publisher ${name}.`,
      "Not verified: your organization's identity is not marked as checked by a reviewer. You can write drafts, but you cannot submit quests or invite students until it is verified.",
    ]);
    expect(whoLines(PUBLISHER_VERIFIED).map(say)).toEqual([
      `You are using Connect as the publisher ${name}.`,
      "Verified: a reviewer checked your organization's identity, nothing more.",
    ]);
    expect(whoLines(PUBLISHER_SUSPENDED).map(say)).toEqual([
      `You are using Connect as the publisher ${name}.`,
      'Suspended. You cannot change your profile, submit quests or invite students. Your publisher page shows the reason.',
    ]);
  });

  it('connect_0004: the unverified sentence holds before the first check and after a withdrawal (no "yet", no "has not checked")', () => {
    const text = say(whoLines(PUBLISHER_UNVERIFIED)[1]);
    expect(text).not.toMatch(/\byet\b/);
    expect(text).not.toMatch(/has not checked/);
  });

  it('roleOf and whoLines agree for every fixture', () => {
    const expected = {
      student_13_17: 'connect.cloud.common.who.student_13_17',
      student_18_plus: 'connect.cloud.common.who.student_18_plus',
      publisher: 'connect.cloud.common.who.publisher',
      reviewer: 'connect.cloud.common.who.reviewer',
    } as const;
    for (const [name, me] of Object.entries(ALL_READY)) expect(whoLines(me)[0].key, name).toBe(expected[roleOf(me)]);
  });

  it('the publisher name is isolated, typed text stays literal, and no account id is in any line', () => {
    const rtl = { ...PUBLISHER_UNVERIFIED, publisher: publisherRow({ display_name: 'מועדון 42 {name}' }) };
    expect(say(whoLines(rtl)[0])).toBe(`You are using Connect as the publisher ${FSI}מועדון 42 {name}${PDI}.`);
    for (const me of Object.values(ALL_READY)) for (const line of whoLines(me)) expect(say(line)).not.toContain(ME);
  });

  it('an unknown publisher status is described as not verified (never as verified or suspended)', () => {
    const odd = { ...PUBLISHER_UNVERIFIED, publisher: publisherRow({ status: 'paused' as never }) };
    expect(whoLines(odd)[1].key).toBe('connect.cloud.common.publisher_status.unverified');
  });
});

describe('the hub links', () => {
  it('lists the other pages this identity may use, with the sign-up link only for adults who can sign up', () => {
    const links = (me: typeof STUDENT_13_17) => hubEntries(me).map((e) => `${e.route}:${e.link}`);
    expect(links(STUDENT_13_17)).toEqual(['quests:connect.cloud.common.nav.quests', 'sharing:connect.cloud.common.nav.sharing']);
    expect(links(STUDENT_18_PLUS)).toEqual([
      'quests:connect.cloud.common.nav.quests',
      'sharing:connect.cloud.common.nav.sharing',
      'publisher:connect.cloud.hub.link.publisher_signup',
    ]);
    expect(links(PUBLISHER_VERIFIED)).toEqual([
      'quests:connect.cloud.common.nav.quests',
      'sharing:connect.cloud.common.nav.sharing',
      'publisher:connect.cloud.hub.link.publisher',
      'talent:connect.cloud.common.nav.talent',
    ]);
    expect(links(REVIEWER)).toEqual([
      'quests:connect.cloud.common.nav.quests',
      'sharing:connect.cloud.common.nav.sharing',
      'review:connect.cloud.common.nav.review',
    ]);
    for (const me of Object.values(ALL_READY)) {
      expect(hubEntries(me).map((e) => e.route)).toEqual(allowedRoutes(me).filter((r) => r !== 'hub'));
      const signup = hubEntries(me).some((e) => e.link === 'connect.cloud.hub.link.publisher_signup');
      expect(signup).toBe(canSignUpAsPublisher(me));
    }
  });
});

describe('error sentences', () => {
  it('one key per client error code: every database code, error and bad_response', () => {
    const codes = [...CONNECT_ERROR_CODES, 'error', 'bad_response'] as ConnectClientError[];
    expect(Object.keys(CLOUD_ERROR_KEYS).sort()).toEqual([...codes].sort());
    for (const code of codes) {
      expect(CLOUD_ERROR_KEYS[code]).toBe(`connect.cloud.error.${code}`);
      expect(cloudErrorKey(code)).toBe(`connect.cloud.error.${code}`);
      expect(CONNECT_CLOUD_MESSAGES[cloudErrorKey(code)], code).toBeTruthy();
    }
    expect(new Set(codes.map((c) => CONNECT_CLOUD_MESSAGES[CLOUD_ERROR_KEYS[c]])).size).toBe(codes.length);
  });

  it('after a write, error and bad_response say it is not clear whether it was done; other codes are the same', () => {
    expect(cloudErrorKey('error', 'write')).toBe('connect.cloud.error.error_write');
    expect(cloudErrorKey('bad_response', 'write')).toBe('connect.cloud.error.bad_response_write');
    for (const key of ['connect.cloud.error.error_write', 'connect.cloud.error.bad_response_write'] as const) {
      expect(formatCloudMessage(key)).toMatch(/not clear whether this was done/);
    }
    for (const code of CONNECT_ERROR_CODES) expect(cloudErrorKey(code, 'write')).toBe(cloudErrorKey(code));
    expect(cloudErrorKey('something_new' as ConnectClientError)).toBe('connect.cloud.error.error');
  });

  it('a paused card says the reason is not shown here; a suspension points to the publisher page, which shows the reason (connect_0004)', () => {
    expect(formatCloudMessage(cloudErrorKey('sharing_locked'))).toMatch(/The reason is not shown here\.$/);
    expect(formatCloudMessage(cloudErrorKey('suspended'))).toMatch(/Your publisher page shows the reason\.$/);
    expect(formatCloudMessage(cloudErrorKey('suspended'))).not.toMatch(/not shown/);
    // nothing_shared also covers "the student blocked you": the sentence must not say why.
    expect(formatCloudMessage(cloudErrorKey('nothing_shared'))).not.toMatch(/block/i);
  });
});

describe('identity state', () => {
  const ok = (value: ConnectIdentity): ConnectResult<ConnectIdentity> => ({ ok: true, value });
  const loaded = (user: string, result: ConnectResult<ConnectIdentity>): LoadedIdentity => ({ user, result });

  it('closed whenever the gate is closed, whatever else is known', () => {
    for (const user of [undefined, null, ME]) {
      for (const l of [null, loaded(ME, ok(STUDENT_13_17)), loaded(ME, { ok: false, code: 'error' })]) {
        expect(identityStateOf(false, user, l)).toEqual({ kind: 'closed' });
      }
    }
  });

  it('loading until the session is known and the identity of that user is read', () => {
    expect(identityStateOf(true, undefined, null)).toEqual({ kind: 'loading' });
    expect(identityStateOf(true, ME, null)).toEqual({ kind: 'loading' });
    // A result for someone else (the user just changed): still loading.
    expect(identityStateOf(true, ME, loaded('someone-else', ok(STUDENT_13_17)))).toEqual({ kind: 'loading' });
  });

  it('signed out, no account, error and ready', () => {
    expect(identityStateOf(true, null, null)).toEqual({ kind: 'signed_out' });
    expect(identityStateOf(true, null, loaded(ME, ok(STUDENT_13_17)))).toEqual({ kind: 'signed_out' });
    expect(identityStateOf(true, ME, loaded(ME, ok({ signedIn: false })))).toEqual({ kind: 'signed_out' });
    expect(identityStateOf(true, ME, loaded(ME, ok({ signedIn: true, accountId: ME, account: null })))).toEqual({ kind: 'no_account' });
    expect(identityStateOf(true, ME, loaded(ME, { ok: false, code: 'bad_response' }))).toEqual({ kind: 'error', code: 'bad_response' });
    expect(identityStateOf(true, ME, loaded(ME, ok(REVIEWER)))).toEqual({ kind: 'ready', identity: REVIEWER });
  });
});

describe('today', () => {
  it('is the UTC date, whatever the local time zone', () => {
    expect(cloudToday(new Date('2026-12-07T23:30:00-05:00'))).toBe('2026-12-08');
    expect(cloudToday(new Date('2026-12-08T01:30:00+09:00'))).toBe('2026-12-07');
    expect(cloudToday(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01-01');
    expect(cloudToday(new Date('2026-03-05T12:00:00Z'))).toBe('2026-03-05');
    expect(cloudToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
