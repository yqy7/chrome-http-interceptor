import { describe, expect, it } from 'vitest';
import {
  type FrameInfo,
  FRAME_STALE_TTL_MS,
  getSiteKey,
  groupFramesByOrigin,
  pickFrameOrigin,
  pruneStaleFrames,
} from '@/core/frames';
import {
  clearTabFrames,
  createFrameRegistry,
  getTabFrames,
  upsertFrame,
} from '@/core/frames/registry';

const NOW = 1_800_000_000_000;

function frame(
  frameId: number,
  url: string,
  updatedAt = NOW,
): FrameInfo {
  return { frameId, url, updatedAt };
}

describe('groupFramesByOrigin', () => {
  it('merges same-origin frames, keeps the top page first, and flags cross-site iframes', () => {
    const groups = groupFramesByOrigin(
      [
        frame(1, 'https://cdn.example.com/lib.js'),
        frame(2, 'https://www.example.com/embed'),
        frame(3, 'https://cdn.example.com/widget'),
        frame(4, 'https://ads.other.com/banner'),
      ],
      'https://www.example.com/page',
    );

    expect(groups.map((group) => group.origin)).toEqual([
      'https://www.example.com',
      'https://ads.other.com',
      'https://cdn.example.com',
    ]);

    const top = groups[0]!;
    expect(top.isTopLevel).toBe(true);
    expect(top.isCrossSite).toBe(false);
    expect(top.sampleUrl).toBe('https://www.example.com/page');

    const cdn = groups.find((group) => group.origin === 'https://cdn.example.com')!;
    expect(cdn.isTopLevel).toBe(false);
    // Same registrable site (example.com) is not cross-site.
    expect(cdn.isCrossSite).toBe(false);
    expect(cdn.frameIds).toEqual([1, 3]);
    expect(cdn.sampleUrl).toBe('https://cdn.example.com/widget');

    const ads = groups.find((group) => group.origin === 'https://ads.other.com')!;
    expect(ads.isCrossSite).toBe(true);
  });

  it('returns a synthetic top-level entry when no frame reported yet', () => {
    const groups = groupFramesByOrigin([], 'https://app.example.com/dashboard');
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      origin: 'https://app.example.com',
      host: 'app.example.com',
      isTopLevel: true,
      isCrossSite: false,
      frameIds: [],
      sampleUrl: 'https://app.example.com/dashboard',
    });
  });

  it('skips empty, malformed, and non-web URLs', () => {
    const groups = groupFramesByOrigin(
      [
        frame(0, ''),
        frame(1, 'not a url'),
        frame(2, 'about:blank'),
        frame(3, 'chrome-extension://abc/page.html'),
        frame(4, 'file:///tmp/a.html'),
      ],
      null,
    );
    expect(groups).toEqual([]);
  });

  it('treats multi-label suffixes as one site', () => {
    expect(getSiteKey('shop.example.co.uk')).toBe('example.co.uk');
    expect(getSiteKey('a.b.example.com')).toBe('example.com');
    expect(getSiteKey('127.0.0.1')).toBe('127.0.0.1');

    const groups = groupFramesByOrigin(
      [frame(1, 'https://static.example.co.uk/app.js')],
      'https://shop.example.co.uk/',
    );
    expect(groups.find((group) => !group.isTopLevel)?.isCrossSite).toBe(false);
  });
});

describe('pruneStaleFrames', () => {
  it('drops reports older than the TTL and keeps the boundary fresh', () => {
    const frames = [
      frame(0, 'https://a.test/', NOW - FRAME_STALE_TTL_MS),
      frame(1, 'https://b.test/', NOW - FRAME_STALE_TTL_MS - 1),
      frame(2, 'https://c.test/', NOW),
      frame(3, 'https://d.test/', Number.NaN),
    ];

    expect(pruneStaleFrames(frames, NOW, FRAME_STALE_TTL_MS)).toEqual([
      frames[0],
      frames[2],
    ]);
  });
});

describe('pickFrameOrigin', () => {
  const groups = groupFramesByOrigin(
    [
      frame(1, 'https://cdn.example.com/a.js'),
      frame(2, 'https://ads.other.com/banner'),
    ],
    'https://www.example.com/',
  );

  it('prefers the requested origin', () => {
    expect(pickFrameOrigin(groups, 'https://ads.other.com')?.origin).toBe(
      'https://ads.other.com',
    );
  });

  it('falls back to the top-level origin for unknown preferences', () => {
    expect(pickFrameOrigin(groups, 'https://missing.test')?.origin).toBe(
      'https://www.example.com',
    );
    expect(pickFrameOrigin(groups, null)?.isTopLevel).toBe(true);
  });

  it('returns null when there are no origins', () => {
    expect(pickFrameOrigin([], 'https://www.example.com')).toBeNull();
  });
});

describe('frame registry', () => {
  it('upserts per frame and replaces an existing report', () => {
    const registry = createFrameRegistry();

    upsertFrame(registry, 7, 0, 'https://app.test/', NOW);
    upsertFrame(registry, 7, 2, 'https://cdn.test/a.js', NOW);
    upsertFrame(registry, 7, 0, 'https://app.test/next', NOW + 10);

    expect(getTabFrames(registry, 7)).toEqual([
      { frameId: 0, url: 'https://app.test/next', updatedAt: NOW + 10 },
      { frameId: 2, url: 'https://cdn.test/a.js', updatedAt: NOW },
    ]);
  });

  it('clears only the requested tab', () => {
    const registry = createFrameRegistry();
    upsertFrame(registry, 1, 0, 'https://one.test/', NOW);
    upsertFrame(registry, 2, 0, 'https://two.test/', NOW);

    clearTabFrames(registry, 1);

    expect(getTabFrames(registry, 1)).toEqual([]);
    expect(getTabFrames(registry, 2)).toHaveLength(1);
    expect(() => clearTabFrames(registry, 999)).not.toThrow();
  });
});
