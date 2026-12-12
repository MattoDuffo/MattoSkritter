import { useMemo, useRef, useState } from 'react';
import {
  LEVELS,
  LEVEL_LABEL,
  RANGES,
  levelHistory,
  sampleTimes,
  type Level,
  type LevelInput,
  type Range,
} from '../lib/proficiency';
import { Seg } from './common';

const COLOR: Record<Level, string> = {
  none: 'var(--lv-none)',
  vhard: 'var(--lv-vhard)',
  hard: 'var(--lv-hard)',
  learned: 'var(--lv-learned)',
  easy: 'var(--lv-easy)',
};

// drawing area, in SVG units (the SVG scales to the card's width)
const W = 340;
const H = 200;
const L = 34;
const R = 8;
const T = 8;
const B = 22;

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function fmtDate(t: number, range: Range, long = false): string {
  const d = new Date(t);
  if (range === '1w') {
    return long
      ? d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric' })
      : d.toLocaleDateString(undefined, { weekday: 'short' });
  }
  if (long || range === '1m' || range === '6m') {
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(long ? { year: 'numeric' } : {}) });
  }
  return d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

/** Number of words at each proficiency level over time, one line per level. */
export function LevelChart({ input, now = Date.now() }: { input: LevelInput; now?: number }) {
  const [range, setRange] = useState<Range>('1m');
  const [hidden, setHidden] = useState<Set<Level>>(() => new Set());
  const [pick, setPick] = useState<{ level: Level; i: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const times = useMemo(() => sampleTimes(range, now), [range, now]);
  const hist = useMemo(() => levelHistory(input, times), [input, times]);
  const shown = LEVELS.filter((l) => !hidden.has(l));
  const yMax = niceMax(Math.max(1, ...hist.flatMap((c) => shown.map((l) => c[l]))));
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - v / yMax) * (H - T - B);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * yMax));
  const xTicks = [0, 1, 2, 3].map((k) => t0 + ((t1 - t0) * (k + 0.5)) / 4);

  const toggle = (l: Level) => {
    const next = new Set(hidden);
    if (next.has(l)) next.delete(l);
    else next.add(l);
    setHidden(next);
    if (pick?.level === l) setPick(null);
  };

  const onClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg || !shown.length) return;
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const py = ((e.clientY - box.top) / box.height) * H;
    const tx = t0 + ((px - L) / (W - L - R)) * (t1 - t0);
    let i = 0;
    for (let k = 1; k < times.length; k++) if (Math.abs(times[k] - tx) < Math.abs(times[i] - tx)) i = k;
    let best: Level | null = null;
    let dist = Infinity;
    for (const l of shown) {
      const d = Math.abs(y(hist[i][l]) - py);
      if (d < dist) {
        dist = d;
        best = l;
      }
    }
    setPick(best && dist <= 24 ? { level: best, i } : null);
  };

  const p = pick && !hidden.has(pick.level) ? pick : null;
  return (
    <div>
      <Seg
        value={range}
        options={RANGES.map((r) => ({ value: r.id, label: r.label }))}
        onChange={(r) => {
          setRange(r);
          setPick(null);
        }}
      />
      <div className="lv-chips">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            className={`lv-chip${hidden.has(l) ? ' off' : ''}`}
            style={{ ['--c' as string]: COLOR[l] }}
            aria-pressed={!hidden.has(l)}
            onClick={() => toggle(l)}
          >
            <i />
            {LEVEL_LABEL[l]} <span className="muted">{hist[hist.length - 1][l]}</span>
          </button>
        ))}
      </div>
      <div className="lv-chart">
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} onClick={onClick} role="img" aria-label="Words per level over time">
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--grid)" strokeWidth={v === 0 ? 1 : 0.6} />
              <text x={L - 5} y={y(v) + 3.5} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t} x={x(t)} y={H - 6} textAnchor="middle">
              {fmtDate(t, range)}
            </text>
          ))}
          {shown.map((l) => (
            <polyline
              key={l}
              points={hist.map((c, i) => `${x(times[i]).toFixed(1)},${y(c[l]).toFixed(1)}`).join(' ')}
              fill="none"
              stroke={COLOR[l]}
              strokeWidth={p?.level === l ? 2.5 : 1.8}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {p && (
            <>
              <line x1={x(times[p.i])} x2={x(times[p.i])} y1={T} y2={H - B} stroke="var(--text-2)" strokeWidth={0.6} strokeDasharray="2 2" />
              <circle cx={x(times[p.i])} cy={y(hist[p.i][p.level])} r={4.5} fill={COLOR[p.level]} stroke="var(--surface)" strokeWidth={2} />
            </>
          )}
        </svg>
        {p && (
          <div
            className="lv-pop"
            style={{
              left: `${Math.min(80, Math.max(20, (100 * x(times[p.i])) / W))}%`,
              top: `${(100 * y(hist[p.i][p.level])) / H}%`,
              ['--c' as string]: COLOR[p.level],
            }}
          >
            <div>
              <i />
              {LEVEL_LABEL[p.level]}: <b>{hist[p.i][p.level]}</b> word{hist[p.i][p.level] === 1 ? '' : 's'}
            </div>
            <div className="small muted">{fmtDate(times[p.i], range, true)}</div>
          </div>
        )}
      </div>
    </div>
  );
}
