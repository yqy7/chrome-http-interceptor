import { describe, expect, it } from 'vitest';
import {
  ASSETS_MANIFEST_FILENAME,
  ASSETS_MANIFEST_SCHEMA_VERSION,
  buildAssetsManifest,
  resolveUniqueAssetNames,
  type AssetManifestEntry,
} from '@/core/devtools/export';

const META = {
  generatedAt: '2026-12-13T04:00:00.000Z',
  extensionVersion: '0.3.0',
  sourceUrl: 'https://app.example.com/dashboard',
};

function makeAsset(overrides: Partial<AssetManifestEntry> = {}): AssetManifestEntry {
  return {
    path: 'logo.png',
    url: 'https://cdn.example.com/logo.png',
    method: 'get',
    status: 200,
    mimeType: 'image/png',
    size: 12345,
    ...overrides,
  };
}

describe('buildAssetsManifest', () => {
  it('builds the root manifest document with normalized fields', () => {
    const manifest = buildAssetsManifest(
      [
        makeAsset(),
        makeAsset({
          path: 'api.json',
          url: 'https://api.example.com/users',
          method: 'POST',
          status: 201,
          mimeType: 'application/json',
          size: 42,
          ruleId: 'rule_1',
          ruleName: 'Mock Users',
          actions: ['requestScript', 'shortCircuitMock'],
        }),
      ],
      META,
    );

    expect(manifest.schemaVersion).toBe(ASSETS_MANIFEST_SCHEMA_VERSION);
    expect(manifest.generatedAt).toBe('2026-12-13T04:00:00.000Z');
    expect(manifest.extensionVersion).toBe('0.3.0');
    expect(manifest.sourceUrl).toBe('https://app.example.com/dashboard');
    expect(manifest.count).toBe(2);
    expect(manifest.count).toBe(manifest.assets.length);
    expect(manifest.assets[0]).toEqual({
      path: 'logo.png',
      url: 'https://cdn.example.com/logo.png',
      method: 'GET',
      status: 200,
      mimeType: 'image/png',
      size: 12345,
    });
    expect(manifest.assets[1]).toMatchObject({
      path: 'api.json',
      method: 'POST',
      status: 201,
      ruleId: 'rule_1',
      ruleName: 'Mock Users',
      actions: ['requestScript', 'shortCircuitMock'],
    });
  });

  it('keeps sourceUrl null and optional fields absent when unavailable', () => {
    const manifest = buildAssetsManifest([makeAsset({ mimeType: undefined, size: undefined })], {
      ...META,
      sourceUrl: null,
    });

    expect(manifest.sourceUrl).toBeNull();
    expect(manifest.assets[0]).toMatchObject({ mimeType: null, size: null });
    expect(manifest.assets[0]).not.toHaveProperty('ruleId');
    expect(manifest.assets[0]).not.toHaveProperty('actions');
  });

  it('produces an empty asset list with a zero count', () => {
    const manifest = buildAssetsManifest([], META);
    expect(manifest.count).toBe(0);
    expect(manifest.assets).toEqual([]);
  });
});

describe('resolveUniqueAssetNames', () => {
  it('deduplicates repeated filenames with the ZIP suffix convention', () => {
    expect(resolveUniqueAssetNames(['a.png', 'a.png', 'b.json'])).toEqual([
      'a.png',
      'a (2).png',
      'b.json',
    ]);
  });

  it('reserves manifest.json so real assets never collide with the manifest', () => {
    const names = resolveUniqueAssetNames(
      ['manifest.json', 'icon.png', 'icon.png'],
      [ASSETS_MANIFEST_FILENAME],
    );

    expect(ASSETS_MANIFEST_FILENAME).toBe('manifest.json');
    expect(names).toEqual(['manifest (2).json', 'icon.png', 'icon (2).png']);
    expect(new Set([ASSETS_MANIFEST_FILENAME, ...names]).size).toBe(
      1 + names.length,
    );
  });

  it('keeps extension of every deduplicated asset intact', () => {
    const names = resolveUniqueAssetNames(['same.svg', 'same.svg']);
    expect(names.every((name) => name.endsWith('.svg'))).toBe(true);
  });
});
