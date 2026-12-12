import { describe, expect, it } from 'vitest';
import {
  moveItem,
  removeById,
  reorderById,
  resolveDropIndex,
} from '@/core/rules/reorder';

interface Item {
  id: string;
}

function ids(items: readonly Item[]): string[] {
  return items.map((item) => item.id);
}

function makeList(...list: string[]): Item[] {
  return list.map((id) => ({ id }));
}

describe('Rule reorder helpers', () => {
  it('moves an item upward (before the previous visible item)', () => {
    const list = makeList('a', 'b', 'c');
    expect(ids(reorderById(list, 'c', 'b', 'before'))).toEqual(['a', 'c', 'b']);
  });

  it('moves an item downward (after the next visible item)', () => {
    const list = makeList('a', 'b', 'c');
    expect(ids(reorderById(list, 'a', 'b', 'after'))).toEqual(['b', 'a', 'c']);
  });

  it('moves an item to the first position', () => {
    const list = makeList('a', 'b', 'c', 'd');
    expect(ids(reorderById(list, 'd', 'a', 'before'))).toEqual([
      'd',
      'a',
      'b',
      'c',
    ]);
  });

  it('moves an item to the last position', () => {
    const list = makeList('a', 'b', 'c', 'd');
    expect(ids(reorderById(list, 'a', 'd', 'after'))).toEqual([
      'b',
      'c',
      'd',
      'a',
    ]);
  });

  it('keeps the order when dropping onto itself or using unknown ids', () => {
    const list = makeList('a', 'b', 'c');
    expect(ids(reorderById(list, 'b', 'b', 'after'))).toEqual(['a', 'b', 'c']);
    expect(ids(reorderById(list, 'missing', 'b', 'before'))).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(ids(reorderById(list, 'a', 'missing', 'after'))).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('maps a filtered visible list onto real indices without disturbing hidden rules', () => {
    const full = makeList('a', 'b', 'c', 'd', 'e');
    // Visible subset (e.g. search results): a, c, e
    // Move c above a: hidden b must stay between a and d.
    expect(ids(reorderById(full, 'c', 'a', 'before'))).toEqual([
      'c',
      'a',
      'b',
      'd',
      'e',
    ]);

    // Move a below c: hidden b/d keep their relative positions.
    expect(ids(reorderById(full, 'a', 'c', 'after'))).toEqual([
      'b',
      'c',
      'a',
      'd',
      'e',
    ]);

    // Move c below e (end of the visible subset).
    expect(ids(reorderById(full, 'c', 'e', 'after'))).toEqual([
      'a',
      'b',
      'd',
      'e',
      'c',
    ]);
  });

  it('resolves insertion indexes for before/after drops', () => {
    expect(resolveDropIndex(0, 1, 'after')).toBe(1);
    expect(resolveDropIndex(2, 0, 'before')).toBe(0);
    expect(resolveDropIndex(0, 2, 'after')).toBe(2);
    expect(resolveDropIndex(1, 2, 'before')).toBe(1);
    expect(resolveDropIndex(3, 1, 'after')).toBe(2);
  });

  it('moveItem ignores invalid indices and clamps the target index', () => {
    const list = makeList('a', 'b', 'c');
    expect(ids(moveItem(list, -1, 1))).toEqual(['a', 'b', 'c']);
    expect(ids(moveItem(list, 0, 99))).toEqual(['b', 'c', 'a']);
    expect(ids(moveItem(list, 1.5, 0))).toEqual(['a', 'b', 'c']);
    expect(ids(moveItem(list, 2, 2))).toEqual(['a', 'b', 'c']);
  });

  it('removes an item while preserving the order of the rest', () => {
    const list = makeList('a', 'b', 'c', 'd');
    expect(ids(removeById(list, 'b'))).toEqual(['a', 'c', 'd']);
    expect(ids(removeById(list, 'missing'))).toEqual(['a', 'b', 'c', 'd']);
  });
});
