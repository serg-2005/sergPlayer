import { describe, expect, it } from 'vitest';
import {
  buildEpgIndex,
  nowNext,
  parseXmltv,
  parseXmltvDate,
} from '../../src/data/parsers/xmltv';
import type { EpgProgramme } from '../../src/data/models';

const HOUR = 3600_000;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);

function programme(start: number, stop: number, title = 'P', channelId = 'a'): EpgProgramme {
  return { channelId, title, start, stop };
}

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<tv>
  <channel id="one"><display-name>One</display-name><display-name>Один</display-name></channel>
  <channel><display-name>No id</display-name></channel>
  <programme channel="one" start="20261123110000 +0000" stop="20261123120000 +0000"><title>Current</title></programme>
  <programme channel="one" start="20261123120000 +0000" stop="20261123130000 +0000"><title>Next</title></programme>
  <programme channel="one" start="20261123130000 +0000" stop="20261123120000 +0000"><title>Backwards</title></programme>
  <programme channel="one" start="20261123140000 +0000"><title>No stop</title></programme>
  <programme start="20261123140000 +0000" stop="20261123150000 +0000"><title>No channel</title></programme>
</tv>`;

describe('parseXmltvDate boundaries', () => {
  it('accepts offsets without a separating space', () => {
    expect(parseXmltvDate('20261123203000+0300')).toBe(Date.UTC(2026, 10, 23, 17, 30));
  });

  it('accepts a date without a time as midnight UTC', () => {
    expect(parseXmltvDate('20261123')).toBe(Date.UTC(2026, 10, 23, 0, 0));
  });

  it('ignores trailing garbage after the timestamp', () => {
    expect(parseXmltvDate(' 20261123203000 +0300 extra')).toBe(Date.UTC(2026, 10, 23, 17, 30));
  });

  it('returns null for junk', () => {
    expect(parseXmltvDate('')).toBeNull();
    expect(parseXmltvDate('not a date')).toBeNull();
    expect(parseXmltvDate('2026-11-23')).toBeNull();
  });

  it('rejects impossible calendar dates', () => {
    expect(parseXmltvDate('20261301000000 +0000')).toBeNull();
    expect(parseXmltvDate('20261132000000 +0000')).toBeNull();
  });
});

describe('parseXmltv', () => {
  it('collects all display names and skips channels without an id', () => {
    const { data } = parseXmltv(XML, NOW);
    expect(data.channels).toHaveLength(1);
    expect(data.channels[0]).toEqual({ id: 'one', names: ['One', 'Один'], icon: undefined });
  });

  it('drops programmes without channel, start or stop and inverted ranges', () => {
    const { data } = parseXmltv(XML, NOW);
    expect(data.programmes.map((entry) => entry.title)).toEqual(['Current', 'Next']);
  });

  it('keeps programmes that straddle the lower prune boundary', () => {
    const start = NOW - 24 * HOUR - HOUR;
    const stop = NOW - 24 * HOUR + HOUR;
    const xml = `<tv><programme channel="a" start="${toXml(start)}" stop="${toXml(stop)}"><title>Straddle</title></programme></tv>`;
    const { data } = parseXmltv(xml, NOW);
    expect(data.programmes).toHaveLength(1);
  });

  it('drops programmes that end before the lower boundary', () => {
    const stop = NOW - 25 * HOUR;
    const xml = `<tv><programme channel="a" start="${toXml(stop - HOUR)}" stop="${toXml(stop)}"><title>Old</title></programme></tv>`;
    expect(parseXmltv(xml, NOW).data.programmes).toEqual([]);
  });

  it('drops programmes that start beyond the upper boundary', () => {
    const start = NOW + 73 * HOUR;
    const xml = `<tv><programme channel="a" start="${toXml(start)}" stop="${toXml(start + HOUR)}"><title>Far</title></programme></tv>`;
    expect(parseXmltv(xml, NOW).data.programmes).toEqual([]);
  });

  it('keeps a programme that starts just before the upper boundary', () => {
    const start = NOW + 72 * HOUR - 1;
    const xml = `<tv><programme channel="a" start="${toXml(start)}" stop="${toXml(start + HOUR)}"><title>Edge</title></programme></tv>`;
    expect(parseXmltv(xml, NOW).data.programmes).toHaveLength(1);
  });

  it('falls back to "Без названия" and trims description/category', () => {
    const start = NOW - HOUR;
    const xml = `<tv><programme channel="a" start="${toXml(start)}" stop="${toXml(start + HOUR)}">
      <desc>  Line   one </desc><category> News </category>
    </programme></tv>`;
    const [entry] = parseXmltv(xml, NOW).data.programmes;
    expect(entry.title).toBe('Без названия');
    expect(entry.description).toBe('Line one');
    expect(entry.category).toBe('News');
  });

  it('sorts programmes by start time', () => {
    const xml = `<tv>
      <programme channel="a" start="${toXml(NOW + HOUR)}" stop="${toXml(NOW + 2 * HOUR)}"><title>Late</title></programme>
      <programme channel="a" start="${toXml(NOW - HOUR)}" stop="${toXml(NOW)}"><title>Early</title></programme>
    </tv>`;
    expect(parseXmltv(xml, NOW).data.programmes.map((entry) => entry.title)).toEqual(['Early', 'Late']);
  });

  it('reports parse errors and empty documents', () => {
    expect(parseXmltv('<tv><programme', NOW).warnings).toContain('epg.parseError');
    expect(parseXmltv('<tv></tv>', NOW).warnings).toEqual(['epg.noChannels', 'epg.noProgrammes']);
  });
});

describe('nowNext', () => {
  const first = programme(100, 200, 'First');
  const second = programme(200, 300, 'Second');
  const third = programme(400, 500, 'Third');

  it('returns nothing for an empty guide', () => {
    expect(nowNext(undefined, 150)).toEqual({});
    expect(nowNext([], 150)).toEqual({});
  });

  it('treats the exact start instant as "now"', () => {
    expect(nowNext([first, second], 100)).toEqual({ now: first, next: second });
  });

  it('switches to the next programme at the exact stop instant', () => {
    expect(nowNext([first, second], 200)).toEqual({ now: second, next: undefined });
  });

  it('handles a gap between programmes', () => {
    expect(nowNext([first, third], 300)).toEqual({ next: third });
    expect(nowNext([first, third], 350)).toEqual({ next: third });
  });

  it('returns no next programme after the guide ends', () => {
    expect(nowNext([first, second], 450)).toEqual({});
    expect(nowNext([first, second], 200 + 100)).toEqual({});
  });

  it('reports a programme ending exactly now as next=undefined when nothing follows', () => {
    expect(nowNext([first], 200)).toEqual({});
  });

  it('ignores a zero-length programme', () => {
    const zero = programme(150, 150, 'Zero');
    expect(nowNext([first, zero, second], 150)).toEqual({ now: first, next: second });
  });

  it('finds the current programme in unsorted input', () => {
    expect(nowNext([third, first], 150)).toEqual({ now: first, next: third });
  });
});

describe('buildEpgIndex', () => {
  it('groups by channel and sorts each list', () => {
    const index = buildEpgIndex([
      programme(300, 400, 'late', 'a'),
      programme(100, 200, 'early', 'b'),
      programme(100, 200, 'early-a', 'a'),
    ]);
    expect(index.get('a')?.map((entry) => entry.title)).toEqual(['early-a', 'late']);
    expect(index.get('b')?.map((entry) => entry.title)).toEqual(['early']);
    expect(index.get('missing')).toBeUndefined();
  });

  it('returns an empty map for no programmes', () => {
    expect(buildEpgIndex([]).size).toBe(0);
  });
});

function toXml(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())} +0000`
  );
}
