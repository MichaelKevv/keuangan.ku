import { readFileSync } from 'node:fs';
import { BRAND } from '@tl/shared/brand';
import { describe, expect, it } from 'vitest';
import capacitor from '../../capacitor.config';

describe('identitas produk', () => {
  it('nama dan id sama di brand.ts, Capacitor, dan Android', () => {
    const xml = readFileSync(
      new URL('../../android/app/src/main/res/values/strings.xml', import.meta.url),
      'utf8',
    );
    expect(capacitor.appName).toBe(BRAND.name);
    expect(capacitor.appId).toBe(BRAND.androidAppId);
    expect(xml).toContain(`<string name="app_name">${BRAND.name}</string>`);
    expect(xml).toContain(`<string name="title_activity_main">${BRAND.name}</string>`);
  });
});
