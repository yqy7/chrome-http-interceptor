/**
 * In-memory frame report registry for the background service worker.
 *
 * The functions mutate the passed `Map` but never touch `chrome.*`, so the
 * upsert / clear / expiry behavior can be unit-tested directly.
 */

import type { FrameInfo } from './index';

/** tabId -> frameId -> last report. */
export type FrameRegistry = Map<number, Map<number, FrameInfo>>;

export function createFrameRegistry(): FrameRegistry {
  return new Map();
}

/** Inserts or replaces the report for one frame. */
export function upsertFrame(
  registry: FrameRegistry,
  tabId: number,
  frameId: number,
  url: string,
  updatedAt: number,
): void {
  let frames = registry.get(tabId);
  if (!frames) {
    frames = new Map();
    registry.set(tabId, frames);
  }
  frames.set(frameId, { frameId, url, updatedAt });
}

/** Removes every frame report for a tab (navigation, tab close). */
export function clearTabFrames(registry: FrameRegistry, tabId: number): void {
  registry.delete(tabId);
}

/** Returns the tab's frames ordered by frame id. */
export function getTabFrames(
  registry: FrameRegistry,
  tabId: number,
): FrameInfo[] {
  const frames = registry.get(tabId);
  if (!frames) return [];
  return [...frames.values()].sort((a, b) => a.frameId - b.frameId);
}
