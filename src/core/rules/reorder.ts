export type DropPosition = 'before' | 'after';

export interface Identifiable {
  id: string;
}

/**
 * Resolve the insertion index (in the array *after* the source item has been
 * removed) for dropping a source item before/after a target item.
 *
 * Example: [A, B, C, D], move B after D -> 3 (append at the end).
 */
export function resolveDropIndex(
  sourceIndex: number,
  targetIndex: number,
  position: DropPosition,
): number {
  const insertBefore = position === 'before' ? targetIndex : targetIndex + 1;
  return sourceIndex < insertBefore ? insertBefore - 1 : insertBefore;
}

/**
 * Move an item within an array. Returns a new array; invalid indices leave the
 * order unchanged. `to` is the desired final index and is clamped.
 */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return [...items];
  if (from < 0 || from >= items.length) return [...items];
  const target = Math.max(0, Math.min(items.length - 1, to));
  if (from === target) return [...items];

  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return next;
  next.splice(target, 0, moved);
  return next;
}

/**
 * Reorder a list by moving `sourceId` right before/after `targetId`.
 *
 * Works for filtered views: because the operation is anchored on the target
 * rule's real index, non-visible rules keep their relative positions and the
 * visible subset only changes order among itself.
 */
export function reorderById<T extends Identifiable>(
  items: readonly T[],
  sourceId: string,
  targetId: string,
  position: DropPosition,
): T[] {
  if (sourceId === targetId) return [...items];

  const sourceIndex = items.findIndex((item) => item.id === sourceId);
  const targetIndex = items.findIndex((item) => item.id === targetId);
  if (sourceIndex === -1 || targetIndex === -1) return [...items];

  const insertAt = resolveDropIndex(sourceIndex, targetIndex, position);
  const next = [...items];
  const [moved] = next.splice(sourceIndex, 1);
  if (moved === undefined) return next;
  next.splice(insertAt, 0, moved);
  return next;
}

/** Remove an item by id while preserving the order of all remaining items. */
export function removeById<T extends Identifiable>(
  items: readonly T[],
  id: string,
): T[] {
  return items.filter((item) => item.id !== id);
}
