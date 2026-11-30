import { describe, expect, it } from 'vitest';
import * as Sentry from '@sentry/browser';
import { sentryOptions } from './client';

/** Runs the real Sentry SDK with our options and captures what it would send, without any network. */
async function captureSent(run: (client: Sentry.BrowserClient, scope: Sentry.Scope) => void): Promise<string> {
  const sent: string[] = [];
  const options = sentryOptions(Sentry, 'https://publickey@o1.ingest.us.sentry.io/1', 'production');
  const client = new Sentry.BrowserClient({
    ...options,
    integrations: [],
    stackParser: Sentry.defaultStackParser,
    transport: () => ({
      send: async (envelope) => {
        sent.push(JSON.stringify(envelope));
        return {};
      },
      flush: async () => true,
    }),
  } as ConstructorParameters<typeof Sentry.BrowserClient>[0]);
  const scope = new Sentry.Scope();
  scope.setClient(client);
  client.init();
  run(client, scope);
  await client.flush(2000);
  return sent.join('\n');
}

describe('what an error report actually contains (L4)', () => {
  it('never carries user details, IP inference, breadcrumbs, extra data, emails or URL parameters', async () => {
    const payload = await captureSent((client, scope) => {
      scope.setUser({ id: 'student-1', email: 'maya.student@school.edu', ip_address: '1.2.3.4' });
      scope.setExtra('profile', { birth_date: '2010-05-01', statuses: ['low_income'] });
      scope.addBreadcrumb({ category: 'ui.input', message: 'typed my essay' });
      scope.setContext('state', { note: 'bus only on weekdays' });
      client.captureException(new TypeError('Could not save journal for maya.student@school.edu'), {}, scope);
    });
    expect(payload).toContain('TypeError');
    expect(payload).toContain('Could not save journal for [email]');
    for (const secret of ['maya.student@school.edu', '1.2.3.4', 'student-1', '2010-05-01', 'low_income', 'typed my essay', 'bus only on weekdays']) {
      expect(payload).not.toContain(secret);
    }
    expect(payload).toContain('"infer_ip":"never"');
  });
});

describe('page address and headers with the real context integration (L4)', () => {
  it('sends the page path and browser type, never URL parameters, fragments or the referrer', async () => {
    const g = globalThis as Record<string, unknown>;
    const saved = { location: g.location, document: g.document, navigator: g.navigator };
    const location = { href: 'https://site.example/account?code=e28a1ce1-c2d9-4497-aa4b-8f3e78b5a10b#access_token=abc' };
    g.location = location;
    g.document = { referrer: 'https://mail.school.edu/inbox?student=maya', location };
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'TestBrowser/1.0' }, configurable: true });
    try {
      const payload = await captureSent((client, scope) => {
        client.addIntegration(Sentry.httpContextIntegration());
        client.captureException(new Error('boom'), {}, scope);
      });
      expect(payload).toContain('https://site.example/account');
      expect(payload).toContain('TestBrowser/1.0');
      for (const secret of ['e28a1ce1', 'access_token', 'mail.school.edu', 'student=maya', 'Referer']) {
        expect(payload).not.toContain(secret);
      }
    } finally {
      g.location = saved.location;
      g.document = saved.document;
      Object.defineProperty(globalThis, 'navigator', { value: saved.navigator, configurable: true });
    }
  });
});
