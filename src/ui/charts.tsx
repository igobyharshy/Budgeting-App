// The two charts Insights needs. Both read well without colour, and each has its numbers in a table too.
import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { inr, shortInr } from './format';

export type Series = { name: string; tone: 'in' | 'out'; values: number[]; /** Drawn as a dashed line. */ average?: number | null };

/** Wider charts are taller too, up to a point. */
const heightFor = (width: number) => Math.round(Math.max(168, Math.min(300, width * 0.36)));

/** Round steps for an axis that covers the values. */
export function ticks(min: number, max: number, count = 3): number[] {
  const span = Math.max(max, 0) - Math.min(min, 0) || 100_00;
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(m => m * power).find(s => s >= rough)!;
  const first = Math.floor(Math.min(min, 0) / step);
  const last = Math.ceil(Math.max(max, 0) / step);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Measured before the first paint, so nothing below it jumps.
  useLayoutEffect(() => {
    if (!ref.current) return;
    setWidth(ref.current.clientWidth);
    const watcher = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Pointing at, touching or arrowing to a month shows its numbers above the plot. */
function Plot({ label, labels, chosen, readout, axis, children }: {
  /** The month the page is about. */ chosen: number;
  label: string; labels: string[]; readout: (index: number) => ReactNode; axis: number[];
  children: (x: (i: number) => number, y: (v: number) => number, width: number, active: number | null, resting: number) => ReactNode;
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const height = heightFor(width);
  const resting = chosen < 0 ? labels.length - 1 : chosen;
  const lo = axis[0]!;
  const hi = axis.at(-1)!;
  const left = 44;
  const band = (width - left) / labels.length;
  const x = (i: number) => left + band * (i + 0.5);
  const y = (v: number) => 8 + (height - 8) * (1 - (v - lo) / (hi - lo));
  const at = (e: React.PointerEvent) => {
    const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / band);
    setActive(Math.max(0, Math.min(labels.length - 1, i)));
  };
  return (
    <div ref={ref} className="chart">
      <div className="chart-readout" aria-live="polite">{readout(active ?? resting)}</div>
      {width > 0 && (
        <svg
          width={width} height={height + 24} role="img" aria-label={label} tabIndex={0}
          onPointerMove={at} onPointerDown={at} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
          onKeyDown={e => {
            const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
            if (!by) return;
            e.preventDefault();
            setActive(Math.max(0, Math.min(labels.length - 1, (active ?? resting) + by)));
          }}
        >
          {axis.map(t => (
            <g key={t}>
              <line x1={left} x2={width} y1={y(t)} y2={y(t)} className={t === 0 ? 'axis' : 'grid'} />
              <text x={left - 8} y={y(t) + 4} textAnchor="end">{shortInr(t)}</text>
            </g>
          ))}
          {active !== null && <rect x={x(active) - band / 2} y={0} width={band} height={height} className="chart-band" rx={8} />}
          {children(x, y, width, active, resting)}
          {labels.map((l, i) => <text key={l} x={x(i)} y={height + 20} textAnchor="middle" className={i === (active ?? resting) ? 'on' : undefined}>{l}</text>)}
        </svg>
      )}
    </div>
  );
}

const Key = ({ tone, children }: { tone: string; children: ReactNode }) => <span className="key"><i className={`dot-${tone}`} />{children}</span>;

export function Columns({ chosen, label, labels, names, series }: { label: string; labels: string[]; names: string[]; series: Series[]; chosen: number }) {
  const all = series.flatMap(s => s.values);
  const axis = ticks(Math.min(...all), Math.max(...all));
  return (
    <>
      <Plot
        label={label} labels={labels} chosen={chosen} axis={axis}
        readout={i => <><strong>{names[i]}</strong>{series.map(s => <Key key={s.name} tone={s.tone}>{s.name} <b>{inr(s.values[i]!)}</b></Key>)}</>}
      >
        {(x, y, width, active) => {
          const averages = series.flatMap(s => (s.average ? [{ tone: s.tone, value: s.average }] : []));
          const thick = Math.min(20, ((width - 44) / labels.length - 10) / series.length);
          return (
            <>
              {series.map((s, si) => s.values.map((v, i) => {
                const left = x(i) + (si - series.length / 2) * (thick + 2) + 1;
                return <path key={`${s.name}${i}`} className={`mark-${s.tone}${active !== null && active !== i ? ' dim' : ''}`} d={column(left, y(0), y(v), thick)} />;
              }))}
              {averages.map(a => (
                <g key={a.tone}>
                  <line className={`average average-${a.tone}`} x1={44} x2={width} y1={y(a.value)} y2={y(a.value)} />
                </g>
              ))}
            </>
          );
        }}
      </Plot>
      {series.filter(s => s.average).map(s => (
        <p key={s.name} className="average-note"><i className={`average-key average-${s.tone}`} />{s.name} {inr(Math.round(s.average! / 100) * 100)} in an average month</p>
      ))}
      <Table names={names} series={series} />
    </>
  );
}

/** Square on the baseline, rounded at the data end. */
function column(x: number, base: number, end: number, width: number): string {
  const r = Math.min(4, Math.abs(base - end), width / 2);
  const dir = end <= base ? 1 : -1;
  return `M${x},${base}V${end + dir * r}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end + dir * r}V${base}Z`;
}

export function Line({ chosen, label, labels, names, name, values }: { label: string; labels: string[]; names: string[]; name: string; values: number[]; chosen: number }) {
  const axis = ticks(Math.min(...values), Math.max(...values));
  return (
    <>
      <Plot label={label} labels={labels} chosen={chosen} axis={axis} readout={i => <><strong>{names[i]}</strong><b>{inr(values[i]!)}</b></>}>
        {(x, y, _, active, resting) => {
          const points = values.map((v, i) => `${x(i)},${y(v)}`);
          const i = active ?? resting;
          return (
            <>
              <path className="area" d={`M${x(0)},${y(0)}L${points.join('L')}L${x(values.length - 1)},${y(0)}Z`} />
              <polyline className="line" points={points.join(' ')} />
              <circle className="point" cx={x(i)} cy={y(values[i]!)} r={5} />
            </>
          );
        }}
      </Plot>
      <Table names={names} series={[{ name, tone: 'in', values }]} />
    </>
  );
}

const Table = ({ names, series }: { names: string[]; series: Series[] }) => (
  <details className="chart-table">
    <summary>Show as a table</summary>
    <table>
      <thead><tr><th scope="col">Month</th>{series.map(s => <th key={s.name} scope="col">{s.name}</th>)}</tr></thead>
      <tbody>{names.map((n, i) => <tr key={n}><th scope="row">{n}</th>{series.map(s => <td key={s.name}>{inr(s.values[i]!)}</td>)}</tr>)}</tbody>
    </table>
  </details>
);
