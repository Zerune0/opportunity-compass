import { describe, expect, it } from 'vitest';
import { MAX_TEXT, scrubEvent, scrubText, stripUrl, type ScrubbableEvent } from './scrub';

describe('error report scrubbing (L4)', () => {
  it('drops query strings and fragments (sign-in links carry one-time codes)', () => {
    expect(stripUrl('https://site.example/account?code=e28a1ce1-c2d9-4497-aa4b-8f3e78b5a10b#access_token=x')).toBe('https://site.example/account');
    expect(stripUrl('/quests/abc?tab=prep')).toBe('/quests/abc');
  });

  it('replaces emails, ids, long numbers and tokens in messages', () => {
    expect(scrubText('No account for maya.student@school.edu')).toBe('No account for [email]');
    expect(scrubText('row e28a1ce1-c2d9-4497-aa4b-8f3e78b5a10b missing')).toBe('row [id] missing');
    expect(scrubText('phone 2015550123 invalid')).toBe('phone [number] invalid');
    expect(scrubText('token sb_publishable_0Et8vmuySxhN22dnf2wuQ leaked')).toBe('token [token] leaked');
  });

  it('replaces quoted text, non-Error rejection values, and caps the length', () => {
    expect(scrubText('Unexpected token \'M\', "My essay about grandma" is not valid JSON')).toBe('Unexpected token [text], [text] is not valid JSON');
    expect(scrubText('Non-Error promise rejection captured with value: I want to study biology')).toBe(
      'Non-Error promise rejection captured with value: [text]',
    );
    expect(scrubText('Object captured as exception with keys: note, school')).toBe('Object captured as exception with keys: [text]');
    expect(scrubText('x'.repeat(500))).toHaveLength(MAX_TEXT + 1);
    expect(scrubText('Cannot read properties of undefined (reading \'weekly_hours\')')).toBe('Cannot read properties of undefined (reading [text])');
  });

  it('keeps only the error, stack, page path and browser; drops user, breadcrumbs, extra, cookies and other headers', () => {
    const event: ScrubbableEvent = {
      message: 'failed for a@b.co',
      user: { ip_address: '{{auto}}', email: 'a@b.co' },
      breadcrumbs: [{ category: 'ui.input', message: 'typed' }],
      extra: { profile: { birth_date: '2010-05-01' } },
      request: {
        url: 'https://site.example/passport?student=maya',
        headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://site.example/account?code=123456789' },
        cookies: { sb: 'x' },
        data: { note: 'secret' },
        query_string: 'student=maya',
      },
      contexts: { browser: { name: 'Chrome' }, os: { name: 'macOS' }, state: { profile: 'x' } },
      exception: {
        values: [
          {
            type: 'TypeError',
            value: 'bad input from a@b.co',
            stacktrace: { frames: [{ filename: 'https://site.example/_next/static/chunks/app.js?v=1', abs_path: 'https://site.example/x.js#y' }] },
          },
        ],
      },
    };
    const out = scrubEvent(event);
    expect(out).not.toHaveProperty('user');
    expect(out).not.toHaveProperty('breadcrumbs');
    expect(out).not.toHaveProperty('extra');
    expect(out.message).toBe('failed for [email]');
    expect(out.request).toEqual({ url: 'https://site.example/passport', headers: { 'User-Agent': 'Mozilla/5.0' } });
    expect(Object.keys(out.contexts!)).toEqual(['browser', 'os']);
    const v = out.exception!.values![0];
    expect(v.type).toBe('TypeError');
    expect(v.value).toBe('bad input from [email]');
    expect(v.stacktrace!.frames![0]).toEqual({ filename: 'https://site.example/_next/static/chunks/app.js', abs_path: 'https://site.example/x.js' });
    expect(event.user).toBeDefined(); // the original is not changed
  });
});
