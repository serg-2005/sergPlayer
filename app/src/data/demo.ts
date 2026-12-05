import type { EpgChannel, EpgData, EpgProgramme } from './models';

const DEMO_EPG_CHANNELS: [string, string][] = [
  ['demo-bbb', 'Big Buck Bunny'],
  ['demo-sintel', 'Sintel'],
  ['demo-tos', 'Tears of Steel'],
  ['demo-bipbop', 'Apple BipBop'],
  ['demo-live1', 'Demo Live 1'],
  ['demo-live2', 'Demo Live 2'],
  ['demo-shift', 'PTS Shift'],
  ['demo-local', 'Big Buck Bunny (локально)'],
  ['demo-hls', 'HLS демо'],
];

const SLOT_TITLES = ['Утро', 'День', 'Вечер', 'Ночь'];
const SLOT_DESCRIPTIONS = [
  'Демонстрационная программа гида передач.',
  'Тестовые данные EPG для проверки интерфейса.',
  'Передача сгенерирована локально и не требует сети.',
];

/** Opaque tile used to verify that a guide icon replaces the initials. */
const DEMO_CHANNEL_ICON =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="14" fill="#5b8cff"/><text x="32" y="42" font-size="26" fill="#fff" text-anchor="middle" font-family="Arial">TV</text></svg>',
  );

/**
 * The demo source ships without a real EPG backend. Generate a rolling guide
 * around the current time so now/next and the EPG column always have data.
 */
export function buildDemoEpg(now = Date.now()): EpgData {
  const slotMs = 2 * 3600_000;
  const base = Math.floor(now / slotMs) * slotMs - slotMs;
  const channels: EpgChannel[] = DEMO_EPG_CHANNELS.map(([id, name]) => ({
    id,
    names: [name],
    icon: DEMO_CHANNEL_ICON,
  }));
  const programmes: EpgProgramme[] = [];
  for (const [id, name] of DEMO_EPG_CHANNELS) {
    for (let index = 0; index < 14; index++) {
      const start = base + index * slotMs;
      const hour = new Date(start).getHours();
      const slot = SLOT_TITLES[Math.floor(hour / 6) % SLOT_TITLES.length];
      programmes.push({
        channelId: id,
        title: `${name}: ${slot}`,
        description: SLOT_DESCRIPTIONS[index % SLOT_DESCRIPTIONS.length],
        category: 'Демо',
        start,
        stop: start + slotMs,
      });
    }
  }
  return { channels, programmes, fetchedAt: now };
}
