/**
 * 总开关 connectCloudOpen()：只有「配置了云端」且「NEXT_PUBLIC_CONNECT_CLOUD 正好是 '1'」时打开；默认关闭。
 * lib/auth/cloud-config（开关从这里读 cloudConfigured）在模块加载时读环境变量，所以每种组合都先 stubEnv 再 resetModules、重新 import。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function gateWith(env: { configured: boolean; flag: string | undefined }): Promise<boolean> {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', env.configured ? 'https://example.supabase.co' : '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', env.configured ? 'public-anon-key' : '');
  vi.stubEnv('NEXT_PUBLIC_CONNECT_CLOUD', env.flag);
  vi.resetModules();
  const { connectCloudOpen } = await import('./gate');
  return connectCloudOpen();
}

describe('connectCloudOpen', () => {
  it('opens only when the cloud is configured and the flag is exactly "1"', async () => {
    expect(await gateWith({ configured: true, flag: '1' })).toBe(true);
  });

  it('is closed by default: no flag, or no cloud configuration', async () => {
    expect(await gateWith({ configured: true, flag: undefined })).toBe(false);
    expect(await gateWith({ configured: false, flag: undefined })).toBe(false);
    expect(await gateWith({ configured: false, flag: '1' })).toBe(false);
  });

  it('any other flag value keeps it closed', async () => {
    for (const flag of ['', '0', 'true', 'TRUE', 'yes', 'on', ' 1', '1 ', '01', '2']) {
      expect(await gateWith({ configured: true, flag }), JSON.stringify(flag)).toBe(false);
    }
  });

  it('half a configuration keeps it closed', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    vi.stubEnv('NEXT_PUBLIC_CONNECT_CLOUD', '1');
    vi.resetModules();
    expect((await import('./gate')).connectCloudOpen()).toBe(false);
  });

  it('writes the variable literally (so Next.js inlines it) and reads no other setting', () => {
    const source = readFileSync(fileURLToPath(new URL('./gate.ts', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).toContain("process.env.NEXT_PUBLIC_CONNECT_CLOUD === '1'");
    expect(source.match(/process\.env\.[A-Z_]+/g)).toEqual(['process.env.NEXT_PUBLIC_CONNECT_CLOUD']);
    expect(source).toMatch(/cloudConfigured\(\) &&/);
  });
});
