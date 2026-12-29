import { describe, expect, it } from 'vitest';
import { parsePortalJson, parsePortalXml } from '../../src/data/parsers/portal';
import { withSearch } from '../../src/data/portal-service';
import type { MediaItem } from '../../src/data/models';
import { sortShowcaseReleases } from '../../src/ui/screens/Portal';

describe('portal XML parser', () => {
  it('flattens groups and keeps page links', () => {
    const xml = `<fxml><page title="Demo">
      <group name="Фильмы">
        <item title="Film" url="https://cdn.example/film.mp4" />
        <item title="Sub page" playlist_url="https://portal.example/page2.fxml" />
      </group>
    </page></fxml>`;
    const result = parsePortalXml(xml, 'https://portal.example/page.fxml');
    expect(result.title).toBe('Demo');
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ name: 'Film', group: 'Фильмы', kind: 'movie' });
    expect(result.items[1]).toMatchObject({ name: 'Sub page', kind: 'page' });
    expect(result.items[1].url).toBe('https://portal.example/page2.fxml');
  });

  it('supports ForkPlayer channel nodes with child stream_url', () => {
    const xml = `<items><channel>
      <title>Channel A</title>
      <logo_30x30>https://img/a.png</logo_30x30>
      <stream_url>https://cdn/a.m3u8</stream_url>
      <group>Live</group>
    </channel></items>`;
    const result = parsePortalXml(xml, 'https://portal.example/list.xml');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      name: 'Channel A',
      url: 'https://cdn/a.m3u8',
      logo: 'https://img/a.png',
      group: 'Live',
      kind: 'live',
    });
  });

  it('resolves relative links against the page', () => {
    const xml = '<fxml><page><item title="Next" playlist_url="next.xml" /></page></fxml>';
    const result = parsePortalXml(xml, 'https://host/dir/page.xml');
    expect(result.items[0].url).toBe('https://host/dir/next.xml');
  });

  it('exposes next_page_url for infinite loading instead of a fake item', () => {
    const xml = `<items><channel><title>A</title><stream_url>https://cdn/a.m3u8</stream_url></channel>
      <next_page_url text="Ещё">https://host/list?page=2</next_page_url></items>`;
    const result = parsePortalXml(xml, 'https://host/list');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].name).toBe('A');
    expect(result.nextPageUrl).toBe('https://host/list?page=2');
    expect(result.items.some((item) => item.name === 'Ещё')).toBe(false);
  });

  it('keeps the search_on prompt and builds search URLs', () => {
    const xml = '<items><channel><title>Search</title><search_on>Введите название</search_on><playlist_url>http://host/search?type=search</playlist_url></channel></items>';
    const result = parsePortalXml(xml, 'http://host/list.xml');
    expect(result.items[0].searchOn).toBe('Введите название');
    expect(withSearch(result.items[0].url, 'матрица')).toContain('search=' + encodeURIComponent('матрица'));
    expect(withSearch('http://host/{search}.xml', 'test')).toBe('http://host/test.xml');
  });

  it('treats magnet links as playable torrents, not pages', () => {
    const xml = `<items><channel>
      <title>Torrent film</title>
      <stream_url>magnet:?xt=urn:btih:abc</stream_url>
    </channel></items>`;
    const result = parsePortalXml(xml, 'https://portal.example/list.xml');
    expect(result.items[0]).toMatchObject({ name: 'Torrent film', kind: 'movie' });
  });

  it('keeps HTML descriptions for the detail panel and plain text for lists', () => {
    const xml = `<items><channel>
      <title>Film</title>
      <stream_url>http://TORRSERVE_IP:8090/stream/fname?link=magnet%3A%3Fxt%3Durn%3Abtih%3Aabc&amp;index=1&amp;play</stream_url>
      <description><![CDATA[<font color="palegreen">Фильм</font><br/><b>1080p</b>]]></description>
    </channel></items>`;
    const result = parsePortalXml(xml, 'http://192.168.1.82/rutor3/index.php?type=kino');
    expect(result.items[0].description).toBe('Фильм 1080p');
    expect(result.items[0].descriptionHtml).toContain('<font color="palegreen">');
    expect(result.items[0].descriptionHtml).toContain('<b>1080p</b>');
    expect(result.items[0].url).toContain('TORRSERVE_IP');
    expect(result.items[0].kind).not.toBe('page');
  });

  it('keeps inline colour markup for legacy FXML titles', () => {
    const xml = `<items><channel>
      <title><![CDATA[Сердце зверя (2026) <font color="gold">4K</font>]]></title>
      <stream_url>https://cdn/film.mp4</stream_url>
    </channel></items>`;
    const result = parsePortalXml(xml, 'https://host/list.xml');
    expect(result.items[0].name).toBe('Сердце зверя (2026) 4K');
    expect(result.items[0].nameHtml).toContain('<font color="gold">4K</font>');
  });

  it('reads force_hlsjs and audio_names for the player', () => {
    const xml = `<items><channel>
      <title>Film</title>
      <stream_url>http://host/hls.php/master.m3u8</stream_url>
      <force_hlsjs>1</force_hlsjs>
      <audio_names><audio_name>Дубляж</audio_name><audio_name>Оригинал</audio_name></audio_names>
    </channel></items>`;
    const result = parsePortalXml(xml, 'https://host/item.php');
    expect(result.items[0]).toMatchObject({
      forceHlsjs: true,
      audioNames: ['Дубляж', 'Оригинал'],
    });
  });

  it('does not treat the items wrapper as a phantom first item', () => {
    const xml = `<items>
      <playlist_name>Root</playlist_name>
      <channel><title>First</title><playlist_url>https://host/one.fxml</playlist_url></channel>
      <channel><title>Search</title><search_on>Query</search_on><playlist_url>https://host/search</playlist_url></channel>
    </items>`;
    const result = parsePortalXml(xml, 'https://host/list.php');
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ name: 'First', searchOn: undefined });
    expect(result.items[1]).toMatchObject({ name: 'Search', searchOn: 'Query' });
  });

  it('reads catalog_options for sort, search and season selection', () => {
    const xml = `<items>
      <catalog_options>
        <option type="sort" title="Сортировка" param="sort" value="popular">
          <value key="popular">По популярности</value>
          <value key="new">По дате</value>
        </option>
        <option type="search" title="Поиск" param="q" placeholder="Название" />
        <option type="season" title="Сезон" param="season" value="1">
          <value key="1">1 сезон</value>
          <value key="2">2 сезон</value>
        </option>
      </catalog_options>
      <channel><title>Episode</title><stream_url>https://cdn/e.mp4</stream_url></channel>
    </items>`;
    const result = parsePortalXml(xml, 'https://host/list.fxml?season=2&q=matrix');
    expect(result.items).toHaveLength(1);
    expect(result.sorts?.map((entry) => entry.value)).toEqual(['popular', 'new']);
    expect(result.sort).toBe('popular');
    expect(result.sortParam).toBe('sort');
    expect(result.controls).toEqual([
      {
        id: 'search:q',
        type: 'search',
        label: 'Поиск',
        param: 'q',
        value: 'matrix',
        placeholder: 'Название',
      },
      {
        id: 'select:season',
        type: 'select',
        label: 'Сезон',
        param: 'season',
        value: '2',
        values: [
          { value: '1', label: '1 сезон' },
          { value: '2', label: '2 сезон' },
        ],
      },
    ]);
    expect(result.items.some((item) => item.name.includes('сезон'))).toBe(false);
  });

  it('reads catalog_options even from a malformed FXML page', () => {
    const xml = `<items><catalog_options>
      <option type="select" title="Жанр" param="genre"><value key="drama">Драма</value></option>
    </catalog_options><channel><title>A</title><stream_url>https://cdn/a.m3u8</stream_url>
    </items>`;
    const result = parsePortalXml(xml, 'https://host/list.fxml?genre=drama');
    expect(result.items).toHaveLength(1);
    expect(result.controls?.[0]).toMatchObject({
      type: 'select',
      label: 'Жанр',
      param: 'genre',
      value: 'drama',
    });
  });

  it('reports malformed XML', () => {
    const result = parsePortalXml('<fxml><page>', 'https://host/p.xml');
    expect(result.warnings).toContain('portal.parseError');
  });
});

describe('portal JSON parser', () => {
  it('parses ForkPlayer channels arrays', () => {
    const json = JSON.stringify({
      title: 'JSON Page',
      channels: [
        {
          title: 'A',
          stream_url: 'https://cdn/a.m3u8',
          logo_30x30: 'https://img/a.png',
          group: 'G',
        },
      ],
    });
    const result = parsePortalJson(json, 'https://host/page.json');
    expect(result.title).toBe('JSON Page');
    expect(result.items[0]).toMatchObject({
      name: 'A',
      url: 'https://cdn/a.m3u8',
      logo: 'https://img/a.png',
      group: 'G',
      kind: 'live',
    });
  });

  it('reads next_page_url from a JSON catalog', () => {
    const json = JSON.stringify({
      playlist_name: 'Kino',
      next_page_url: 'http://host/list?page=2',
      channels: [{ title: 'A', stream_url: 'https://cdn/a.m3u8' }],
    });
    const result = parsePortalJson(json, 'http://host/list?page=1');
    expect(result.nextPageUrl).toBe('http://host/list?page=2');
    expect(result.items).toHaveLength(1);
  });

  it('tolerates a BOM and byte-count prefix before JSON', () => {
    const json = '\uFEFF22 {"playlist_name":"Kino","next_page_url":"http://host/list?page=2","channels":[{"title":"A","stream_url":"https://cdn/a.m3u8"}]}';
    const result = parsePortalJson(json, 'http://host/list?page=1');
    expect(result.title).toBe('Kino');
    expect(result.items).toHaveLength(1);
    expect(result.nextPageUrl).toBe('http://host/list?page=2');
  });

  it('uses object keys as category names', () => {    const json = JSON.stringify({
      Фильмы: [{ name: 'Film', url: 'https://cdn/film.mp4' }],
      Сериалы: [{ name: 'Show', url: 'https://cdn/show.m3u8' }],
    });
    const result = parsePortalJson(json, 'https://host/page.json');
    const groups = result.items.map((item) => item.group).sort();
    expect(groups).toEqual(['Сериалы', 'Фильмы']);
  });

  it('treats absolute non-media URLs as pages', () => {
    const json = JSON.stringify([{ title: 'Page', url: 'https://portal.example/page' }]);
    const result = parsePortalJson(json, 'https://host/page.json');
    expect(result.items[0].kind).toBe('page');
  });

  it('keeps a magnet playlist_url playable', () => {
    const json = JSON.stringify([{ title: 'Torrent', playlist_url: 'magnet:?xt=urn:btih:abc' }]);
    const result = parsePortalJson(json, 'https://host/page.json');
    expect(result.items[0]).toMatchObject({ kind: 'movie', url: 'magnet:?xt=urn:btih:abc' });
  });

  it('keeps a stream URL without an extension playable', () => {
    const json = JSON.stringify([{ title: 'Stream', stream_url: 'https://cdn.example/live?id=1' }]);
    const result = parsePortalJson(json, 'https://host/page.json');
    expect(result.items[0].kind).not.toBe('page');
  });

  it('keeps playlist_url as a navigation item', () => {
    const json = JSON.stringify([{ title: 'Sub', playlist_url: 'sub.json' }]);
    const result = parsePortalJson(json, 'https://host/dir/page.json');
    expect(result.items[0].kind).toBe('page');
    expect(result.items[0].url).toBe('https://host/dir/sub.json');
  });

  it('handles bad JSON', () => {
    const result = parsePortalJson('{oops', 'https://host/page.json');
    expect(result.warnings).toContain('portal.badJson');
  });
});

describe('release page flags (prokladka)', () => {
  it('reads force_list / direct_play / keep_in_list from FXML', () => {
    const xml = `<items>
      <playlist_name>noname</playlist_name>
      <force_list>1</force_list>
      <channel>
        <title>Смотреть</title>
        <stream_url>https://cdn.example/film.mkv</stream_url>
        <direct_play>0</direct_play>
      </channel>
      <channel>
        <title>Fallback</title>
        <stream_url>magnet:?xt=urn:btih:abc</stream_url>
        <direct_play>0</direct_play>
        <keep_in_list>1</keep_in_list>
      </channel>
    </items>`;
    const result = parsePortalXml(xml, 'https://host/release.fxml');
    expect(result.forceList).toBe(true);
    expect(result.items[0]).toMatchObject({ directPlay: false, kind: 'movie' });
    expect(result.items[0].keepInList).toBeUndefined();
    expect(result.items[1]).toMatchObject({ directPlay: false, keepInList: true });
  });

  it('reads the same flags from the tolerant XML path', () => {
    const xml = `<items><force_list>1</force_list><channel><title>Смотреть</title>
      <stream_url>https://cdn/a.mkv</stream_url><direct_play>0</direct_play></channel>
      <channel><title>Second</title><stream_url>https://cdn/b.mkv</stream_url>
      <keep_in_list>1</keep_in_list>`;
    const result = parsePortalXml(xml, 'https://host/release.fxml');
    expect(result.forceList).toBe(true);
    expect(result.items[0].directPlay).toBe(false);
    expect(result.items[1].keepInList).toBe(true);
  });

  it('reads forceList / directPlay / keepInList from JSON', () => {
    const json = JSON.stringify({
      playlist_name: 'noname',
      forceList: true,
      channels: [
        { title: 'Смотреть', stream_url: 'https://cdn/a.mkv', directPlay: false },
        { title: 'Fallback', stream_url: 'magnet:?xt=urn:btih:abc', directPlay: false, keepInList: true },
      ],
    });
    const result = parsePortalJson(json, 'https://host/release.json');
    expect(result.forceList).toBe(true);
    expect(result.items[0].directPlay).toBe(false);
    expect(result.items[1].keepInList).toBe(true);
  });
});

describe('sortShowcaseReleases', () => {
  const mk = (id: string, seeds?: number): MediaItem => ({
    id,
    name: id,
    url: `http://example/${id}`,
    kind: 'movie',
    ...(seeds !== undefined ? { seeds } : {}),
  });

  it('orders active torrents by seeds desc, online sources next, and zero-seed torrents last', () => {
    const items = [
      mk('dead-1', 0),
      mk('online-1'),
      mk('tor-low', 5),
      mk('tor-tie-a', 42),
      mk('online-2'),
      mk('tor-high', 120),
      mk('tor-tie-b', 42),
      mk('dead-2', 0),
    ];
    expect(sortShowcaseReleases(items).map((item) => item.id)).toEqual([
      'tor-high',
      'tor-tie-a',
      'tor-tie-b',
      'tor-low',
      'online-1',
      'online-2',
      'dead-1',
      'dead-2',
    ]);
  });
});
