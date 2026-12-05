import { describe, expect, it } from 'vitest';
import { parsePortalJson, parsePortalXml } from '../../src/data/parsers/portal';

describe('FXML portal parser edge cases', () => {
  it('uses the nearest nested group and resolves relative stream URLs', () => {
    const xml = `<fxml>
      <page>
        <group name="Outer">
          <group name="Inner">
            <item title="Deep" url="streams/deep.m3u8" />
          </group>
        </group>
      </page>
    </fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/dir/page.fxml');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].group).toBe('Inner');
    expect(result.items[0].url).toBe('http://portal.example/dir/streams/deep.m3u8');
    expect(result.items[0].kind).toBe('live');
  });

  it('walks at most four unnamed ancestors when looking for a group', () => {
    const xml = `<fxml><group name="L1"><w1><w2><w3><w4>
      <item title="Too deep" url="http://cdn.example/deep.m3u8" />
    </w4></w3></w2></w1></group></fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/page.fxml');
    expect(result.items[0].group).toBe('Без группы');
  });

  it('finds a group three unnamed ancestors up', () => {
    const xml = `<fxml><group name="L1"><w1><w2><w3>
      <item title="Deep enough" url="http://cdn.example/deep.m3u8" />
    </w3></w2></w1></group></fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/page.fxml');
    expect(result.items[0].group).toBe('L1');
  });

  it('inherits groups from a category attribute on a container', () => {
    const xml = `<fxml><section category="  Cinema  "><item title="Film" url="http://cdn.example/f.mp4" /></section></fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/page.fxml');
    expect(result.items[0].group).toBe('Cinema');
    expect(result.items[0].kind).toBe('movie');
  });

  it('reads a child <stream_url> and a child <title>', () => {
    const xml = `<catalog><entry>
      <title>  Child   title </title>
      <stream_url>parts/one.m3u8</stream_url>
    </entry></catalog>`;
    const result = parsePortalXml(xml, 'http://host/a/b.xml');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      name: 'Child title',
      url: 'http://host/a/parts/one.m3u8',
      kind: 'live',
    });
  });

  it('turns an embedded URL in a cmd attribute into a playable item', () => {
    const xml = `<fxml><item title="Play me" cmd="openPlayer('http://cdn.example/v.mp4')" /></fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/p.fxml');
    expect(result.items[0]).toMatchObject({ url: 'http://cdn.example/v.mp4', kind: 'movie' });
  });

  it('keeps non-media pages as navigation items', () => {
    const xml = `<fxml><item title="Next page" cmd="goto('http://portal.example/dir/next.fxml')" /></fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/dir/p.fxml');
    expect(result.items[0]).toMatchObject({ url: 'http://portal.example/dir/next.fxml', kind: 'page' });
  });

  it('drops relative navigation commands that carry no absolute URL', () => {
    const xml = `<fxml><item title="Next page" cmd="goto('next.fxml')" /></fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/dir/p.fxml');
    expect(result.items).toEqual([]);
  });

  it('resolves relative logos and de-duplicates identical entries', () => {
    const xml = `<fxml><group name="G">
      <item title="One" url="http://cdn.example/one.m3u8" img="/img/one.png" />
      <item title="One" url="http://cdn.example/one.m3u8" img="/img/one.png" />
    </group></fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/dir/p.fxml');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].logo).toBe('http://portal.example/img/one.png');
  });

  it('ignores nodes without a title or without a link', () => {
    const xml = `<fxml><page>
      <item url="http://cdn.example/no-name.m3u8" />
      <item title="No link" />
      <item title="Good" url="http://cdn.example/good.m3u8" />
    </page></fxml>`;
    const result = parsePortalXml(xml, 'http://portal.example/p.fxml');
    expect(result.items.map((item) => item.name)).toEqual(['Good']);
  });

  it('takes the title from a root child element', () => {
    const result = parsePortalXml(
      '<fxml><title>Root title</title><item title="A" url="http://x/a.ts" /></fxml>',
      'http://x/p.fxml',
    );
    expect(result.title).toBe('Root title');
  });

  it('reports an empty document', () => {
    const result = parsePortalXml('<fxml><page title="Empty" /></fxml>', 'http://x/p.fxml');
    expect(result.items).toEqual([]);
    expect(result.groups).toEqual([]);
    expect(result.warnings).toContain('portal.empty');
  });
});

describe('JSON portal parser edge cases', () => {
  it('inherits the first container key as the group for deep nesting', () => {
    const json = JSON.stringify({
      catalog: {
        Жанры: {
          Боевики: [{ name: 'A', url: 'http://cdn.example/a.mp4' }],
        },
      },
    });
    const result = parsePortalJson(json, 'http://host/dir/page.json');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].group).toBe('catalog');
  });

  it('uses an explicit group over the inherited one', () => {
    const json = JSON.stringify({
      cat: [{ name: 'A', url: 'http://cdn.example/a.mp4', group: 'Own group' }],
    });
    const result = parsePortalJson(json, 'http://host/page.json');
    expect(result.items[0].group).toBe('Own group');
  });

  it('derives a group from a named category object', () => {
    const json = JSON.stringify([
      { name: 'News', items: [{ name: 'CNN', url: 'http://cdn.example/cnn.m3u8' }] },
    ]);
    const result = parsePortalJson(json, 'http://host/page.json');
    expect(result.items[0].group).toBe('News');
    expect(result.items[0].kind).toBe('live');
  });

  it('accepts numeric ids, names and urls', () => {
    const json = JSON.stringify({ id: 42, name: 7, url: 'http://cdn.example/42.mp4' });
    const result = parsePortalJson(json, 'http://host/page.json');
    expect(result.items[0]).toMatchObject({ id: '42', name: '7', kind: 'movie' });
  });

  it('does not descend into a record that already yields a playable item', () => {
    const json = JSON.stringify({
      list: [
        {
          name: 'Parent',
          url: 'http://cdn.example/parent.mp4',
          children: [{ name: 'Child', url: 'http://cdn.example/child.mp4' }],
        },
      ],
    });
    const result = parsePortalJson(json, 'http://host/page.json');
    expect(result.items.map((item) => item.name)).toEqual(['Parent']);
  });

  it('treats a cmd record as navigation even over http', () => {
    const json = JSON.stringify([{ name: 'Page', cmd: 'http://host/catalog.fxml' }]);
    const result = parsePortalJson(json, 'http://host/dir/page.json');
    expect(result.items[0].kind).toBe('page');
    expect(result.items[0].url).toBe('http://host/catalog.fxml');
  });

  it('de-duplicates repeated records', () => {
    const record = { name: 'Same', url: 'http://cdn.example/same.m3u8' };
    const json = JSON.stringify({ a: [record], b: [record] });
    const result = parsePortalJson(json, 'http://host/page.json');
    expect(result.items).toHaveLength(1);
  });

  it('ignores records with a link but no name', () => {
    const json = JSON.stringify({ a: { url: 'http://cdn.example/x.mp4' } });
    const result = parsePortalJson(json, 'http://host/page.json');
    expect(result.items).toEqual([]);
    expect(result.warnings).toContain('portal.empty');
  });

  it('rejects a JSON scalar payload without items', () => {
    const result = parsePortalJson('42', 'http://host/page.json');
    expect(result.items).toEqual([]);
    expect(result.warnings).toContain('portal.empty');
  });

  it('keeps the root title but does not turn it into an item', () => {
    const json = JSON.stringify({ title: 'Catalog', list: [{ name: 'A', url: 'http://cdn.example/a.mp4' }] });
    const result = parsePortalJson(json, 'http://host/page.json');
    expect(result.title).toBe('Catalog');
    expect(result.items).toHaveLength(1);
  });
});
