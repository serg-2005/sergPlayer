import type { JSX } from 'preact';
import { settings } from '../../core/settings';
import { playerOpen } from '../../media/player-state';

/**
 * Returns true between December 15 and January 15 inclusive.
 */
export function isSnowSeason(now = new Date()): boolean {
  const month = now.getMonth();
  const day = now.getDate();
  return (month === 11 && day >= 15) || (month === 0 && day <= 15);
}

interface FlakeSpec {
  left: string;
  size: string;
  opacity: number;
  duration: string;
  delay: string;
  drift: string;
}

const FLAKES: FlakeSpec[] = Array.from({ length: 16 }, (_, i) => {
  const left = ((i * 53 + 7) % 97) + 1;
  const sizePx = 4 + ((i * 5) % 6);
  const durSec = 9 + ((i * 3) % 9);
  const delaySec = -((i * 1.37) % durSec).toFixed(2);
  const driftPx = ((i % 2 === 0 ? 1 : -1) * (12 + (i % 5) * 8));
  return {
    left: `${left}%`,
    size: `${sizePx}px`,
    opacity: Number((0.28 + ((i % 5) * 0.1)).toFixed(2)),
    duration: `${durSec}s`,
    delay: `${delaySec}s`,
    drift: `${driftPx}px`,
  };
});

export function Snowfall({ now }: { now?: Date }): JSX.Element | null {
  if (!settings.value.animations || playerOpen.value || !isSnowSeason(now)) {
    return null;
  }
  return (
    <div class="snowfall" aria-hidden="true">
      {FLAKES.map((f, idx) => (
        <span
          key={idx}
          class="snowflake"
          style={{
            left: f.left,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
            animationDuration: f.duration,
            animationDelay: f.delay,
            ['--snow-drift' as string]: f.drift,
          }}
        />
      ))}
    </div>
  );
}
