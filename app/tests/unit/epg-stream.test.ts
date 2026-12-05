import { afterEach, describe, expect, it, vi } from 'vitest';
import { gzipSync } from 'fflate';
import { EpgLoadError, loadEpgStream, XmltvStream } from '../../src/data/epg-stream';
import { parseXmltv } from '../../src/data/parsers/xmltv';

const NOW = Date.UTC(2026, 10, 23, 15, 0, 0);
const HOUR = 3600_000;

function stamp(offsetHours: number): string {
  const date = new Date(NOW + offsetHours * HOUR);
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0');
  return (
    `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())} +0000`
  );
}

const XML = `<?xml version="1.0" encoding="utf-8"?>
<tv>
  <channel id="one">
    <display-name lang="ru">Channel One</display-name>
    <display-name>Первый</display-name>
    <icon src="http://example.test/one.png" />
  </channel>
  <channel id="two"><display-name>Channel &amp; Two</display-name></channel>
  <programme start="${stamp(-30)}" stop="${stamp(-29)}" channel="one"><title>Long past</title></programme>
  <programme start="${stamp(-3)}" stop="${stamp(2)}" channel="one">
    <title>Evening &lt;news&gt; "live"</title>
    <desc lang="ru">
      Details with   spaces
      and a second line &amp; an entity.
    </desc>
    <category>News</category>
  </programme>
  <programme start="${stamp(2)}" stop="${stamp(3)}" channel="one"><title><![CDATA[Movie <b>raw</b>]]></title></programme>
  <programme start="${stamp(4)}" stop="${stamp(5)}" channel="two"><title>Late show</title><desc>${'x'.repeat(500)}</desc></programme>
  <programme start="${stamp(60)}" stop="${stamp(61)}" channel="two"><title>Too far ahead</title></programme>
</tv>
`;

const encoder = new TextEncoder();

function parseInChunks(xml: string, chunkSize: number, window = { start: NOW - 6 * HOUR, end: NOW + 30 * HOUR }) {
  const bytes = encoder.encode(xml);
  const stream = new XmltvStream(new TextDecoder(), window.start, window.end);
  for (let offset = 0; offset < bytes.length; offset += chunkSize) stream.push(bytes.slice(offset, offset + chunkSize));
  return stream.finish();
}

describe('XmltvStream', () => {
  it('parses channels, icons, entities and CDATA', () => {
    const data = parseInChunks(XML, 64);
    expect(data.channels.map((channel) => channel.id)).toEqual(['one', 'two']);
    expect(data.channels[0].names).toEqual(['Channel One', 'Первый']);
    expect(data.channels[0].icon).toBe('http://example.test/one.png');
    expect(data.channels[1].names).toEqual(['Channel & Two']);
    const titles = data.programmes.map((programme) => programme.title);
    expect(titles).toEqual(['Evening <news> "live"', 'Movie <b>raw</b>', 'Late show']);
    const evening = data.programmes[0];
    expect(evening.description).toBe('Details with spaces and a second line & an entity.');
  });

  it('keeps only the programme window and caps descriptions', () => {
    const data = parseInChunks(XML, 1000);
    expect(data.programmes.some((programme) => programme.title === 'Long past')).toBe(false);
    expect(data.programmes.some((programme) => programme.title === 'Too far ahead')).toBe(false);
    // The programme that is running now is kept even though it started earlier.
    expect(data.programmes[0].start).toBe(NOW - 3 * HOUR);
    expect(data.programmes[2].title).toBe('Late show');
    expect(data.programmes[2].description).toHaveLength(240);
  });

  it.each([1, 7, 13, 64, 257, 4096])('gives the same result for any chunk size (%i bytes)', (size) => {
    const reference = parseInChunks(XML, 1_000_000);
    const { fetchedAt: _referenceTime, ...referenceData } = reference;
    const { fetchedAt: _chunkTime, ...chunkData } = parseInChunks(XML, size);
    expect(chunkData).toEqual(referenceData);
  });

  it('agrees with the DOM parser on the same document', () => {
    const window = { start: NOW - 6 * HOUR, end: NOW + 30 * HOUR };
    const dom = parseXmltv(XML, NOW).data;
    const inWindow = dom.programmes.filter((programme) => programme.stop >= window.start && programme.start <= window.end);
    const stream = parseInChunks(XML, 37, window);
    expect(stream.channels).toEqual(dom.channels);
    expect(stream.programmes).toEqual(
      inWindow.map((programme) => ({
        channelId: programme.channelId,
        title: programme.title,
        start: programme.start,
        stop: programme.stop,
        description: programme.description ? programme.description.slice(0, 240) : undefined,
      })),
    );
  });

  it('reads timestamps with offsets and bare dates', () => {
    const xml = `<tv><channel id="c"><display-name>C</display-name></channel>
      <programme start="20261123180000 +0300" stop="20261123190000 +0300" channel="c"><title>A</title></programme>
      <programme start="20261123" stop="20261124" channel="c"><title>B</title></programme>
      <programme start="20261132180000 +0300" stop="20261201000000 +0300" channel="c"><title>Bad</title></programme>
      <programme start="20261123080000 -0500" stop="20261123090000 -0500" channel="c"><title>C</title></programme>
    </tv>`;
    const data = parseInChunks(xml, 11, { start: 0, end: Date.UTC(2027, 0, 1) });
    expect(data.programmes.map((programme) => [programme.title, programme.start])).toEqual([
      ['A', Date.UTC(2026, 10, 23, 15, 0)],
      ['B', Date.UTC(2026, 10, 23)],
      ['C', Date.UTC(2026, 10, 23, 13, 0)],
    ]);
  });
});

function respondWith(body: Uint8Array, options: { chunk?: number; status?: number; headers?: Record<string, string> } = {}) {
  const { chunk = 8192, status = 200, headers = {} } = options;
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= body.length) return controller.close();
      controller.enqueue(body.subarray(offset, Math.min(offset + chunk, body.length)));
      offset += chunk;
      return undefined;
    },
  });
  return new Response(stream, { status, headers });
}

describe('loadEpgStream', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('downloads a plain XMLTV file and reports progress', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      respondWith(encoder.encode(XML), { chunk: 512, headers: { 'content-length': String(XML.length) } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const progress: number[] = [];
    const data = await loadEpgStream('http://example.test/guide.xml', {
      window: { start: NOW - 6 * HOUR, end: NOW + 30 * HOUR },
      onProgress: (loaded) => progress.push(loaded),
    });
    expect(data.channels).toHaveLength(2);
    expect(data.programmes).toHaveLength(3);
    expect(progress[progress.length - 1]).toBe(XML.length);
    // The guide is requested on its own: no device identity goes to a third party.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit' });
    expect(fetchMock.mock.calls[0][0]).toBe('http://example.test/guide.xml');
  });

  it('inflates a gzip archive while it is downloaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respondWith(gzipSync(encoder.encode(XML)), { chunk: 300 })));
    const data = await loadEpgStream('http://example.test/guide.xml.gz', {
      window: { start: NOW - 6 * HOUR, end: NOW + 30 * HOUR },
    });
    expect(data.channels[0].icon).toBe('http://example.test/one.png');
    expect(data.programmes.map((programme) => programme.title)).toContain('Evening <news> "live"');
  });

  it('refuses oversized and failed downloads', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respondWith(gzipSync(encoder.encode(XML)), { chunk: 300 })));
    await expect(
      loadEpgStream('http://example.test/guide.xml.gz', {
        window: { start: 0, end: 1 },
        maxBytes: 100,
      }),
    ).rejects.toMatchObject({ name: 'EpgLoadError', kind: 'tooLarge' });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respondWith(encoder.encode('nope'), { status: 404 })));
    const failure = await loadEpgStream('http://example.test/missing.xml', { window: { start: 0, end: 1 } }).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(EpgLoadError);
    expect((failure as EpgLoadError).message).toMatch(/^HTTP 404/);
  });

  it('gives up when the server stops sending data', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(encoder.encode('<tv>'));
                // ...and nothing else ever arrives.
              },
            }),
            { headers: { 'content-length': '50000000' } },
          ),
        ),
      );
      const pending = loadEpgStream('http://example.test/stalled.xml', {
        window: { start: 0, end: 1 },
        idleMs: 1000,
      });
      const assertion = expect(pending).rejects.toMatchObject({ kind: 'timeout' });
      await vi.advanceTimersByTimeAsync(1500);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('parses a UTF-16 document', async () => {
    const utf16 = new Uint8Array(XML.length * 2 + 2);
    utf16[0] = 0xff;
    utf16[1] = 0xfe;
    for (let i = 0; i < XML.length; i++) {
      const code = XML.charCodeAt(i);
      utf16[2 + i * 2] = code & 0xff;
      utf16[3 + i * 2] = code >> 8;
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respondWith(utf16, { chunk: 64 })));
    const data = await loadEpgStream('http://example.test/guide.xml', {
      window: { start: NOW - 6 * HOUR, end: NOW + 30 * HOUR },
    });
    expect(data.programmes.map((programme) => programme.title)).toContain('Evening <news> "live"');
  });
});
