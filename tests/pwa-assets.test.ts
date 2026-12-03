import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const publicDir = resolve(root, 'public');

describe('PWA assets', () => {
  it('has a self-contained install manifest whose icon targets exist', () => {
    const manifest = JSON.parse(readFileSync(resolve(publicDir, 'manifest.webmanifest'), 'utf8')) as {
      name: string;
      start_url: string;
      scope: string;
      display: string;
      icons: Array<{ src: string; purpose: string }>;
    };

    expect(manifest.name).toBe('Odd One');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);

    for (const icon of manifest.icons) {
      expect(icon.src.startsWith('./')).toBe(true);
      expect(existsSync(resolve(publicDir, icon.src.slice(2)))).toBe(true);
    }
  });

  it('keeps every core service-worker fallback on disk', () => {
    const sw = readFileSync(resolve(publicDir, 'sw.js'), 'utf8');
    const coreUrlsMatch = sw.match(/const CORE_URLS = \[([\s\S]*?)\];/);
    expect(coreUrlsMatch).not.toBeNull();

    const paths = [...(coreUrlsMatch?.[1] ?? '').matchAll(/'([^']+)'/g)].map((match) => match[1]);
    expect(paths).toContain('/');
    expect(paths).toContain('/offline.html');
    expect(paths).toContain('/manifest.webmanifest');

    for (const path of paths.filter((value) => value !== '/')) {
      expect(existsSync(resolve(publicDir, path.slice(1)))).toBe(true);
    }
  });
});
