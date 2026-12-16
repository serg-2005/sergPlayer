import { describe, expect, it } from 'vitest';
import type { MediaItem } from '../../src/data/models';
import { parseEpisodeOrderKey, resolveNextAutoIndex } from '../../src/media/player';

function makeItem(id: string, name: string): MediaItem {
  return { id, name, url: `https://example.com/${id}.mp4`, kind: 'movie' };
}

describe('parseEpisodeOrderKey', () => {
  it('parses SxxExx, Russian season/episode, and bare episode titles', () => {
    expect(parseEpisodeOrderKey('Show.S02E05.1080p.mkv')).toBe(20005);
    expect(parseEpisodeOrderKey('2 сезон 10 серия')).toBe(20010);
    expect(parseEpisodeOrderKey('10 серия')).toBe(10);
    expect(parseEpisodeOrderKey('Episode 12')).toBe(12);
    expect(parseEpisodeOrderKey('Some Movie 2025')).toBeNull();
  });
});

describe('resolveNextAutoIndex', () => {
  it('advances forward for ascending episode lists and stops after the last episode', () => {
    const queue = [
      makeItem('1', '1 серия'),
      makeItem('2', '2 серия'),
      makeItem('3', '3 серия'),
    ];
    expect(resolveNextAutoIndex(queue, 0)).toBe(1);
    expect(resolveNextAutoIndex(queue, 1)).toBe(2);
    expect(resolveNextAutoIndex(queue, 2)).toBeNull();
  });

  it('advances toward higher episode numbers and stops after the latest episode when list is newest-first', () => {
    const queue = [
      makeItem('10', '10 серия'),
      makeItem('9', '9 серия'),
      makeItem('8', '8 серия'),
    ];
    expect(resolveNextAutoIndex(queue, 2)).toBe(1);
    expect(resolveNextAutoIndex(queue, 1)).toBe(0);
    expect(resolveNextAutoIndex(queue, 0)).toBeNull();
  });

  it('keeps forward advance for non-episodic VOD queues', () => {
    const queue = [
      makeItem('a', 'Part One'),
      makeItem('b', 'Part Two'),
    ];
    expect(resolveNextAutoIndex(queue, 0)).toBe(1);
    expect(resolveNextAutoIndex(queue, 1)).toBeNull();
  });
});
