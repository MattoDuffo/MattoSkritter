import { useLayoutEffect, useRef } from 'react';
import type { Bar } from '../lib/statDetail';

/**
 * Bar chart that shows two weeks' worth of bars and scrolls sideways for the rest.
 * With `onSelect`, each bar can be tapped; `selected` is highlighted and the others dimmed.
 */
export function BarChart({
  bars,
  startAtEnd,
  selected,
  onSelect,
}: {
  bars: Bar[];
  startAtEnd?: boolean;
  selected?: number | null;
  onSelect?: (i: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (startAtEnd && ref.current) ref.current.scrollLeft = ref.current.scrollWidth;
  }, [bars, startAtEnd]);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const picking = selected !== null && selected !== undefined;
  return (
    <div className="bars-scroll" ref={ref}>
      <div className={`bars${onSelect ? ' tappable' : ''}${picking ? ' picking' : ''}`}>
        {bars.map((b, i) => {
          const body = (
            <>
              <span className="n">{b.top ?? (b.value || '')}</span>
              <div style={{ height: `${(100 * b.value) / max}%` }} />
              <span className="l">{b.l1}</span>
              {b.l2 !== undefined && <span className={`l${b.mark ? ' m' : ''}`}>{b.l2 || ' '}</span>}
            </>
          );
          return onSelect ? (
            <button
              className={`bar${selected === i ? ' selected' : ''}`}
              key={i}
              onClick={() => onSelect(i)}
              aria-pressed={selected === i}
              aria-label={`${b.l1} ${b.l2 ?? ''}: ${b.value}`}
            >
              {body}
            </button>
          ) : (
            <div className="bar" key={i}>
              {body}
            </div>
          );
        })}
      </div>
    </div>
  );
}
