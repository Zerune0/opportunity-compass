/**
 * ./safe-link 的 safeHttpsUrl：只有 https、全部是可打印 ASCII（没有空格、控制字符、方向控制、零宽字符、非 ASCII）、
 * 能解析、有主机名、没有用户名密码的地址才原样返回；其余一律 null（页面不画链接，也不显示地址）。
 */
import { describe, expect, it } from 'vitest';
import { safeHttpsUrl } from './safe-link';

describe('safeHttpsUrl', () => {
  it('returns a plain https address unchanged', () => {
    for (const url of [
      'https://example.org',
      'https://example.org/',
      'https://example.org/apply?term=2027&lang=en#form',
      'https://sub.example.org:8443/a/b-c_d~e/%E4%BD%A0',
      'https://xn--80ak6aa92e.com/',
      'https://example.org/path(1)/[x]',
    ]) {
      expect(safeHttpsUrl(url), url).toBe(url);
    }
  });

  it('nothing, or not text: null', () => {
    for (const value of [null, undefined, '', 'https://', 42 as unknown as string, {} as unknown as string]) {
      expect(safeHttpsUrl(value), String(value)).toBeNull();
    }
  });

  it('only lower-case https', () => {
    for (const url of [
      'http://example.org',
      'HTTPS://example.org',
      'Https://example.org',
      'javascript:alert(1)',
      'data:text/html,hi',
      'ftp://example.org',
      '//example.org',
      '/connect/cloud',
      'example.org',
      'https:example.org',
      'https:/example.org',
      ' https://example.org',
    ]) {
      expect(safeHttpsUrl(url), url).toBeNull();
    }
  });

  it('spaces, control characters and anything outside printable ASCII: null', () => {
    for (const url of [
      'https://example.org/a b',
      'https://example.org/\ta',
      'https://example.org/\na',
      'https://example.org/ ',
      'https://example.org/\u0000',
      'https://example.org/\u007f',
      'https://example.org/ ',
      // Right-to-left override: the shown address would read backwards.
      'https://example.org/‮fdp.exe',
      'https://example.org/⁦x⁩',
      // Zero-width characters.
      'https://exa​mple.org/',
      'https://example.org/﻿',
      // Look-alike letters (Cyrillic а) and other non-ASCII text.
      'https://exаmple.org/',
      'https://例子.测试/',
      'https://example.org/café',
      'https://example.org/😀',
    ]) {
      expect(safeHttpsUrl(url), JSON.stringify(url)).toBeNull();
    }
  });

  it('R2-3: a backslash is refused (browsers read it as "/", so the shown text would point somewhere else)', () => {
    const bypass = 'https://evil.example\\@good.example/';
    // What the browser would do with it: the real host is evil.example, "@good.example" lands in the path.
    expect(new URL(bypass).hostname).toBe('evil.example');
    expect(new URL(bypass).username).toBe('');
    for (const url of [bypass, 'https://example.org\\path', 'https://example.org/a\\b', 'https://example.org/?q=\\x', 'https://example.org/#\\']) {
      expect(safeHttpsUrl(url), url).toBeNull();
    }
  });

  it('R2-3: the address is shown only when the parser changes nothing (apart from adding "/" after a bare host name)', () => {
    for (const url of [
      // Extra slashes: the host is the first name after them.
      'https:///example.org/',
      'https:////example.org/',
      // Dot segments are removed by the parser.
      'https://example.org/a/../b',
      'https://example.org/./a',
      'https://example.org/a/%2e%2e/b',
      // Upper-case host names and the default port are rewritten.
      'https://EXAMPLE.org/',
      'https://Example.Org',
      'https://example.org:443/',
      // Characters the parser encodes.
      'https://example.org/"x"',
      'https://example.org/<x>',
      'https://example.org/`x`',
      'https://example.org/{x}',
      "https://example.org/?q='x'",
      // A query or fragment right after the host gets a "/" put in front of it.
      'https://example.org?x=1',
      'https://example.org#top',
      // An IPv4 address written another way.
      'https://0x7f.1/',
    ]) {
      expect(new URL(url).href, url).not.toBe(url);
      expect(safeHttpsUrl(url), url).toBeNull();
    }
    // Unchanged, or only "/" added after the host: shown as written.
    for (const url of ['https://example.org', 'https://example.org/a%20b?q=x+y&r=~z', 'https://example.org/Universit%C3%A4t', 'https://www.xn--uni-kln-e1a.de/']) {
      expect(safeHttpsUrl(url), url).toBe(url);
    }
    // Percent-encoded text stays encoded when shown: no visual effect.
    expect(safeHttpsUrl('https://example.org/%E2%80%AE%00')).toBe('https://example.org/%E2%80%AE%00');
    expect(safeHttpsUrl('https://exa%00mple.org/')).toBeNull();
  });

  it('T-1 (kept): ordinary non-ASCII addresses are not shown; their encoded form (what the address bar copies) is', () => {
    for (const [raw, encoded] of [
      ['https://de.wikipedia.org/wiki/Universität', 'https://de.wikipedia.org/wiki/Universit%C3%A4t'],
      ['https://www.uni-köln.de/', 'https://www.xn--uni-kln-e1a.de/'],
    ]) {
      expect(safeHttpsUrl(raw), raw).toBeNull();
      expect(new URL(raw).href).toBe(encoded);
      expect(safeHttpsUrl(encoded), encoded).toBe(encoded);
    }
  });

  it('must parse with a host, and must not carry a user name or password', () => {
    for (const url of [
      'https://good.example@evil.example/',
      'https://user:pass@example.org/',
      'https://:pass@example.org/',
      'https://example.org:99999/',
      'https://[::1/',
      'https://%zz/',
    ]) {
      expect(safeHttpsUrl(url), url).toBeNull();
    }
  });
});
