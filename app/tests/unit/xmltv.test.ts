import { describe, expect, it } from 'vitest';
import { buildEpgIndex, nowNext, parseXmltv, parseXmltvDate } from '../../src/data/parsers/xmltv';
import { buildDemoEpg } from '../../src/data/demo';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<tv>
  <channel id="one"><display-name>Channel One</display-name></channel>
  <channel id="two"><display-name>Channel Two</display-name></channel>
  <programme start="20261123200000 +0300" stop="20261123210000 +0300" channel="one">
    <title>Evening news</title><desc>Details</desc><category>News</category>
  </programme>
  <programme start="20261123210000 +0300" stop="20261123220000 +0300" channel="one">
    <title>Movie</title>
  </programme>
  <programme start="20200101000000 +0000" stop="20200101010000 +0000" channel="two">
    <title>Old show</title>
  </programme>
</tv>`;

describe('XMLTV', () => {
  it('parses timestamps with timezone offsets', () => {
    expect(parseXmltvDate('20261123203000 +0300')).toBe(Date.UTC(2026, 10, 23, 17, 30, 0));
    expect(parseXmltvDate('20261123203000 -0500')).toBe(Date.UTC(2026, 10, 24, 1, 30, 0));
    expect(parseXmltvDate('bad')).toBeNull();
  });

  it('parses channels and prunes old programmes', () => {
    const now = Date.UTC(2026, 10, 23, 18, 0, 0);
    const { data, warnings } = parseXmltv(XML, now);
    expect(data.channels).toHaveLength(2);
    expect(data.channels[0].names).toEqual(['Channel One']);
    expect(data.programmes.length).toBe(2);
    expect(data.programmes.some((programme) => programme.title === 'Old show')).toBe(false);
    expect(warnings).toHaveLength(0);
  });

  it('finds now and next programmes', () => {
    const now = Date.UTC(2026, 10, 23, 17, 30, 0);
    const { data } = parseXmltv(XML, now);
    const programmes = data.programmes.filter((programme) => programme.channelId === 'one');
    const { now: current, next } = nowNext(programmes, now);
    expect(current?.title).toBe('Evening news');
    expect(next?.title).toBe('Movie');
  });

  it('builds a sorted index', () => {
    const programmes = [
      { channelId: 'a', title: 'late', start: 300, stop: 400 },
      { channelId: 'a', title: 'early', start: 100, stop: 200 },
    ];
    const index = buildEpgIndex(programmes);
    expect(index.get('a')?.map((programme) => programme.title)).toEqual(['early', 'late']);
  });

  it('generates a rolling demo guide', () => {
    const now = Date.UTC(2026, 10, 23, 12, 0, 0);
    const demo = buildDemoEpg(now);
    expect(demo.channels.length).toBeGreaterThanOrEqual(7);
    expect(demo.programmes.length).toBeGreaterThan(50);
    const programmes = demo.programmes.filter((programme) => programme.channelId === 'demo-bbb');
    const { now: current, next } = nowNext(programmes, now);
    expect(current).toBeDefined();
    expect(next).toBeDefined();
    expect(current!.start).toBeLessThanOrEqual(now);
  });
});
