import { describe, expect, it } from 'vitest';
import { LruMap, LruSet } from '../../src/core/lru';

describe('LruMap', () => {
  it('evicts the least-recently-used key when exceeding maxSize', () => {
    const map = new LruMap<string, number>(2);
    map.set('a', 1);
    map.set('b', 2);
    map.set('c', 3);

    expect(map.size).toBe(2);
    expect(map.has('a')).toBe(false);
    expect(map.get('b')).toBe(2);
    expect(map.get('c')).toBe(3);
  });

  it('refreshes recency on get() and existing-key set()', () => {
    const map = new LruMap<string, number>(2);
    map.set('a', 1);
    map.set('b', 2);
    expect(map.get('a')).toBe(1); // 'a' becomes MRU; 'b' becomes LRU
    map.set('c', 3); // evicts 'b'

    expect(map.has('a')).toBe(true);
    expect(map.has('b')).toBe(false);
    expect(map.has('c')).toBe(true);

    map.set('a', 10); // update existing key -> becomes MRU; 'c' becomes LRU
    expect(map.size).toBe(2);
    map.set('d', 4); // evicts 'c'
    expect(map.has('c')).toBe(false);
    expect(map.get('a')).toBe(10);
    expect(map.get('d')).toBe(4);
  });

  it('supports delete() and clear()', () => {
    const map = new LruMap<string, number>(3);
    map.set('a', 1).set('b', 2);
    expect(map.delete('a')).toBe(true);
    expect(map.delete('a')).toBe(false);
    expect(map.size).toBe(1);
    map.clear();
    expect(map.size).toBe(0);
    expect(map.get('b')).toBeUndefined();
  });
});

describe('LruSet', () => {
  it('evicts the oldest entry beyond maxSize and refreshes recency on re-add', () => {
    const set = new LruSet<string>(2);
    set.add('a');
    set.add('b');
    set.add('a'); // refresh 'a' as MRU; 'b' is now LRU
    set.add('c'); // evicts 'b'

    expect(set.size).toBe(2);
    expect(set.has('a')).toBe(true);
    expect(set.has('b')).toBe(false);
    expect(set.has('c')).toBe(true);

    expect(set.delete('a')).toBe(true);
    expect(set.size).toBe(1);
    set.clear();
    expect(set.size).toBe(0);
  });
});
