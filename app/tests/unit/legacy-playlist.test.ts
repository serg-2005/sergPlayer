import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePortalXml } from '../../src/data/parsers/portal';

const xml = fs.readFileSync(path.join(process.cwd(), 'tests/fixtures/test.xml'), 'utf8');

describe('legacy test.xml playlist', () => {
  it('parses malformed channels from the owner playlist', () => {
    const result = parsePortalXml(xml, 'http://192.168.1.82/test.xml');
    expect(result.title).toContain('Playlist by Rjevsky');
    expect(result.items.length).toBeGreaterThanOrEqual(10);
    const seasonvar = result.items.find((item) => item.name === 'seasonvar');
    expect(seasonvar).toMatchObject({
      kind: 'page',
      url: 'http://192.168.1.82/seasonvar/index.php',
      description: 'Cериалы',
    });
    expect(result.items.some((item) => item.name === 'TV')).toBe(true);
    expect(new Set(result.items.map((item) => item.id)).size).toBe(result.items.length);
  });
});
