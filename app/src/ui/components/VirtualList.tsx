import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { registerCustomNav, type CustomHandler } from '../../core/focus';
import type { NavCommand } from '../../core/keys';

export interface VirtualListProps<T> {
  items: T[];
  selected: number;
  onSelect: (index: number) => void;
  onActivate?: (index: number) => void;
  renderRow: (item: T, index: number, selected: boolean) => ComponentChildren;
  rowHeightRem: number;
  ariaLabel: string;
  className?: string;
  onCommand?: (command: NavCommand, index: number) => boolean;
  onReady?: (el: HTMLDivElement | null) => void;
  empty?: ComponentChildren;
  activateOnClick?: boolean;
  autofocus?: boolean;
}

/**
 * Windowed list with D-pad-first behaviour. Only visible rows are in the DOM,
 * which keeps 10k-channel playlists fast on TV hardware.
 */
export function VirtualList<T>({
  items,
  selected,
  onSelect,
  onActivate,
  renderRow,
  rowHeightRem,
  ariaLabel,
  className,
  onCommand,
  onReady,
  empty,
  activateOnClick = true,
  autofocus,
}: VirtualListProps<T>): JSX.Element {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef(selected);
  const lastSelectedProp = useRef(selected);
  const [height, setHeight] = useState(0);
  const latest = useRef({ items, selected, onSelect, onActivate, onCommand });
  latest.current = { items, selected, onSelect, onActivate, onCommand };

  // Sync during render, not in an effect: a delayed effect from an older
  // render used to overwrite a newer D-pad selection and swallow a keypress.
  if (selected !== lastSelectedProp.current) {
    lastSelectedProp.current = selected;
    selectedRef.current = selected;
  }

  useEffect(() => {
    if (items.length && selected >= items.length) onSelect(items.length - 1);
  }, [selected, items.length]);

  useEffect(() => {
    const measure = () => {
      if (rootRef.current) setHeight(rootRef.current.clientHeight);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (observer && rootRef.current) observer.observe(rootRef.current);
    window.addEventListener('resize', measure);
    window.addEventListener('sp-content-resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('sp-content-resize', measure);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const handler: CustomHandler = (command) => {
      const state = latest.current;
      const total = state.items.length;
      if (!total) return false;
      const current = selectedRef.current;
      if (command === 'up' || command === 'down') {
        const delta = command === 'up' ? -1 : 1;
        const next = Math.max(0, Math.min(total - 1, current + delta));
        if (next !== current) {
          selectedRef.current = next;
          state.onSelect(next);
        }
        return true;
      }
      if (command === 'chup' || command === 'chdown') {
        const delta = command === 'chup' ? -10 : 10;
        const next = Math.max(0, Math.min(total - 1, current + delta));
        if (next !== current) {
          selectedRef.current = next;
          state.onSelect(next);
        }
        return true;
      }
      if (command === 'ok') {
        state.onActivate?.(selectedRef.current);
        return true;
      }
      if (state.onCommand) return state.onCommand(command, current);
      return false;
    };
    return registerCustomNav(root, handler);
  }, []);

  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const rowHeight = rowHeightRem * rem;
  const viewport = height || 500;
  const visibleCount = Math.max(4, Math.ceil(viewport / rowHeight) + 2);
  const maxStart = Math.max(0, items.length - visibleCount);
  const start = Math.max(0, Math.min(maxStart, selected - Math.floor(visibleCount / 2)));
  const end = Math.min(items.length, start + visibleCount);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !items.length) return;
    const target = Math.max(0, Math.min(root.scrollHeight - root.clientHeight, selected * rowHeight - (root.clientHeight - rowHeight) / 2));
    root.scrollTop = target;
  }, [selected, rowHeight, items.length, viewport]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const state = latest.current;
      if (!state.items.length) return;
      const delta = event.deltaY > 0 ? 1 : -1;
      const next = Math.max(0, Math.min(state.items.length - 1, selectedRef.current + delta));
      if (next !== selectedRef.current) {
        selectedRef.current = next;
        state.onSelect(next);
      }
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div
      ref={(el) => {
        rootRef.current = el;
        onReady?.(el);
      }}
      class={`channel-list ${className || ''}`}
      data-focusable
      data-autofocus={autofocus ? '' : undefined}
      role="listbox"
      aria-label={ariaLabel}
      tabIndex={-1}
    >
      {!items.length ? empty : null}
      <div class="channel-spacer" style={{ height: `${items.length * rowHeight}px` }}>
        {items.slice(start, end).map((item, offset) => {
          const index = start + offset;
          const isSelected = index === selected;
          return (
            <div
              key={index}
              style={{ top: `${index * rowHeight}px`, height: `${rowHeight}px` }}
              class={`channel-row ${isSelected ? 'selected' : ''}`}
              role="option"
              aria-selected={isSelected}
              onClick={() => {
                onSelect(index);
                if (activateOnClick) onActivate?.(index);
                else rootRef.current?.focus();
              }}
            >
              {renderRow(item, index, isSelected)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
