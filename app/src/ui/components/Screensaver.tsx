import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { setActivityHandler } from '../../core/input';
import { settings } from '../../core/settings';
import { formatCalendar, formatClock } from '../../core/utils';
import { player } from '../../media/player-state';

const POSITIONS: [number, number][] = [
  [22, 26], [50, 22], [78, 26],
  [22, 50], [50, 50], [78, 50],
  [22, 74], [50, 78], [78, 74],
];

/**
 * OLED burn-in protection. It never covers playing/buffering content, and
 * every minute the dim date/time jumps to another screen zone.
 */
export function Screensaver(): JSX.Element | null {
  const [active, setActive] = useState(false);
  const [now, setNow] = useState(new Date());
  const [position, setPosition] = useState(4);
  const activeRef = useRef(false);
  const delay = settings.value.screensaverSec;
  const language = settings.value.language;
  const tz = settings.value.timezoneOffset;
  const status = player.value.status;
  const contentActive = player.value.open && (status === 'playing' || status === 'buffering' || status === 'loading');

  useEffect(() => {
    if (contentActive && activeRef.current) {
      activeRef.current = false;
      setActive(false);
    }
  }, [contentActive]);

  useEffect(() => {
    let timer = 0;
    const clear = (): void => {
      if (timer) window.clearTimeout(timer);
      timer = 0;
    };
    const arm = (): void => {
      clear();
      if (contentActive || delay <= 0) return;
      timer = window.setTimeout(() => {
        activeRef.current = true;
        setNow(new Date());
        setPosition(Math.floor(Math.random() * POSITIONS.length));
        setActive(true);
      }, delay * 1000);
    };
    const onActivity = (): boolean => {
      const wasActive = activeRef.current;
      if (wasActive) {
        activeRef.current = false;
        setActive(false);
      }
      arm();
      return wasActive;
    };
    setActivityHandler(onActivity);
    arm();
    return () => {
      clear();
      setActivityHandler(null);
    };
  }, [contentActive, delay]);

  useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const timer = window.setInterval(() => {
      setNow(new Date());
      setPosition((value) => (value + 1) % POSITIONS.length);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!active) return null;
  const [left, top] = POSITIONS[position] || POSITIONS[4];
  return (
    <div class="screensaver" role="status" aria-label={`${formatClock(now, tz)}, ${formatCalendar(now, tz, language)}`}>
      <div class="screensaver-clock" style={{ left: `${left}%`, top: `${top}%` }}>
        <div class="screensaver-time">{formatClock(now, tz)}</div>
        <div class="screensaver-date">{formatCalendar(now, tz, language)}</div>
      </div>
    </div>
  );
}
