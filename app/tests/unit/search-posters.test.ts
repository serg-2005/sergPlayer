import { describe, expect, it } from 'vitest';
import { extractTitleCandidates } from '../../src/data/search-service';

describe('extractTitleCandidates', () => {
  it('extracts Russian, original title, and year from torrent release names', () => {
    const res = extractTitleCandidates('Матрица / The Matrix (1999) BDRip 1080p');
    expect(res.year).toBe('1999');
    expect(res.titles).toContain('матрица');
    expect(res.titles).toContain('thematrix');
  });

  it('strips leading bracket tags, ё->е normalization, and season suffixes', () => {
    const res = extractTitleCandidates('[4K] Зелёная миля 1-2 сезон S01E01 WEB-DL 2160p', 'The Green Mile');
    expect(res.titles).toContain('зеленаямиля');
    expect(res.titles).toContain('thegreenmile');
  });

  it('ignores single-character fragments and handles plain titles', () => {
    const res = extractTitleCandidates('Дюна (2021)');
    expect(res.year).toBe('2021');
    expect(res.titles).toEqual(['дюна']);
  });
});
