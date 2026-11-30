import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders, sentryOrigin, supabaseOrigin } from './headers';

const directive = (csp: string, name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

describe('security headers (L4)', () => {
  it('sends every header the launch checklist asks for', () => {
    const keys = securityHeaders().map((h) => h.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        'Content-Security-Policy',
        'X-Content-Type-Options',
        'Referrer-Policy',
        'Permissions-Policy',
        'X-Frame-Options',
        'Strict-Transport-Security',
      ]),
    );
  });

  it('only this site by default; no framing, plugins, or outside forms', () => {
    const csp = contentSecurityPolicy();
    expect(directive(csp, 'default-src')).toBe("default-src 'self'");
    expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(csp, 'object-src')).toBe("object-src 'none'");
    expect(directive(csp, 'form-action')).toBe("form-action 'self'");
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self'");
    expect(directive(csp, 'frame-src')).toBe("frame-src 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
    expect(securityHeaders().find((h) => h.key === 'X-Frame-Options')?.value).toBe('DENY');
    expect(securityHeaders().find((h) => h.key === 'X-Content-Type-Options')?.value).toBe('nosniff');
  });

  it('allows Supabase only when it is configured, by origin only', () => {
    const csp = contentSecurityPolicy({ supabaseUrl: 'https://abc.supabase.co/rest/v1?x=1' });
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co");
  });

  it('ignores a Supabase variable that is not https or not a URL', () => {
    expect(supabaseOrigin('http://abc.supabase.co')).toBeNull();
    expect(supabaseOrigin('javascript:alert(1)')).toBeNull();
    expect(supabaseOrigin('not a url')).toBeNull();
    expect(supabaseOrigin('')).toBeNull();
    expect(directive(contentSecurityPolicy({ supabaseUrl: 'abc' }), 'connect-src')).toBe("connect-src 'self'");
  });

  it('a local http Supabase (CLI) is allowed in development only', () => {
    expect(directive(contentSecurityPolicy({ supabaseUrl: 'http://127.0.0.1:54321' }), 'connect-src')).toBe("connect-src 'self'");
    expect(directive(contentSecurityPolicy({ supabaseUrl: 'http://127.0.0.1:54321', dev: true }), 'connect-src')).toBe(
      "connect-src 'self' http://127.0.0.1:54321 ws://127.0.0.1:54321 ws:",
    );
  });

  it('allows the Sentry ingest host only for a real sentry.io DSN', () => {
    const dsn = 'https://abc123@o4501.ingest.us.sentry.io/4502';
    expect(sentryOrigin(dsn)).toBe('https://o4501.ingest.us.sentry.io');
    expect(directive(contentSecurityPolicy({ sentryDsn: dsn }), 'connect-src')).toBe("connect-src 'self' https://o4501.ingest.us.sentry.io");
    expect(sentryOrigin('https://abc@evil.example/1')).toBeNull();
    expect(sentryOrigin('https://abc@sentry.io.evil.example/1')).toBeNull();
    expect(sentryOrigin('http://abc@o1.ingest.sentry.io/1')).toBeNull();
    expect(sentryOrigin(undefined)).toBeNull();
  });

  it('eval and websockets only in development', () => {
    expect(directive(contentSecurityPolicy(), 'script-src')).not.toContain('unsafe-eval');
    const dev = contentSecurityPolicy({ dev: true });
    expect(directive(dev, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(dev, 'connect-src')).toContain('ws:');
    expect(dev).not.toContain('upgrade-insecure-requests');
  });
});
