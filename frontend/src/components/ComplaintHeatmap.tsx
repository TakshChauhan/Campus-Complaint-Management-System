import { useCallback, useEffect, useMemo, useState } from 'react';
import { getDailyComplaintActivityApi } from '../api/admin';
import { errorMessage } from '../api/client';
import { DailyComplaintActivity } from '../types';
import { Alert, Button, Panel, Skeleton } from './ui';

const RANGES = [
  { days: 91, label: '3 months' },
  { days: 182, label: '6 months' },
  { days: 365, label: '12 months' },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];
const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });
const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

interface Cell {
  date: string;
  count: number;
  level: number;
}

/** Parse "YYYY-MM-DD" as a UTC date so weekday maths never shifts by timezone. */
function parseDay(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/** 0 for no complaints, then 1–4 by share of the busiest day (GitHub-style). */
function levelFor(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Group days into week columns (Sunday first); leading/trailing gaps are null. */
function buildWeeks(data: DailyComplaintActivity): (Cell | null)[][] {
  const weeks: (Cell | null)[][] = [];
  let week: (Cell | null)[] = [];
  if (data.days.length > 0) {
    const firstWeekday = parseDay(data.days[0].date).getUTCDay();
    for (let i = 0; i < firstWeekday; i += 1) week.push(null);
  }
  for (const day of data.days) {
    week.push({ date: day.date, count: day.count, level: levelFor(day.count, data.max_count) });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length > 0) {
    while (week.length < 7) week.push(null);
    weeks.push(week);
  }
  return weeks;
}

/**
 * Admin dashboard: complaints submitted per day, as a calendar heatmap.
 * Darker green = more complaints that day. Hover or focus a day for its count.
 */
export function ComplaintHeatmap() {
  const [days, setDays] = useState<number>(182);
  const [data, setData] = useState<DailyComplaintActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hovered, setHovered] = useState<Cell | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      getDailyComplaintActivityApi(days, signal)
        .then((result) => setData(result))
        .catch((err) => {
          if (!signal?.aborted) setError(errorMessage(err, "Couldn't load daily complaint activity."));
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [days],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const weeks = useMemo(() => (data ? buildWeeks(data) : []), [data]);

  // Month label above the first week column that starts in a new month.
  const monthLabels = useMemo(() => {
    let last = -1;
    return weeks.map((week) => {
      const first = week.find((c): c is Cell => c !== null);
      if (!first) return '';
      const month = parseDay(first.date).getUTCMonth();
      if (month === last) return '';
      last = month;
      return monthFmt.format(parseDay(first.date));
    });
  }, [weeks]);

  const busiest = useMemo(() => {
    if (!data || data.max_count === 0) return null;
    return data.days.reduce((best, d) => (d.count > best.count ? d : best), data.days[0]);
  }, [data]);

  const activeDays = data ? data.days.filter((d) => d.count > 0).length : 0;
  const describe = (cell: Cell) => `${plural(cell.count, 'complaint')} on ${dayFmt.format(parseDay(cell.date))}`;

  return (
    <Panel
      title="Daily complaint activity"
      className="heatmap-panel"
      action={
        <div className="heatmap-range" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button
              key={r.days}
              type="button"
              className={['heatmap-range__btn', days === r.days && 'is-active'].filter(Boolean).join(' ')}
              aria-pressed={days === r.days}
              onClick={() => setDays(r.days)}
            >
              {r.label}
            </button>
          ))}
        </div>
      }
    >
      {error ? (
        <Alert
          tone="error"
          title="Couldn't load activity"
          action={
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => load()}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : loading && !data ? (
        <div aria-busy="true" aria-label="Loading daily complaint activity">
          <Skeleton width="100%" height={120} />
        </div>
      ) : data ? (
        <>
          <p className="heatmap-summary" data-testid="heatmap-summary">
            <strong>{plural(data.total, 'complaint')}</strong> submitted on {plural(activeDays, 'day')} between{' '}
            {dayFmt.format(parseDay(data.start_date))} and {dayFmt.format(parseDay(data.end_date))}
            {busiest ? (
              <>
                {' '}
                · busiest day {dayFmt.format(parseDay(busiest.date))} ({busiest.count})
              </>
            ) : null}
          </p>

          <div className={['heatmap-scroll', loading && 'is-refreshing'].filter(Boolean).join(' ')}>
            <div
              className="heatmap"
              style={{ ['--heatmap-weeks' as string]: weeks.length }}
              role="grid"
              aria-label={`Complaints submitted per day, last ${days} days`}
            >
              <div className="heatmap__corner" aria-hidden="true" />
              {monthLabels.map((label, i) => (
                <div key={`m-${i}`} className="heatmap__month" aria-hidden="true" style={{ gridColumn: i + 2, gridRow: 1 }}>
                  {label}
                </div>
              ))}
              {WEEKDAY_LABELS.map((label, row) => (
                <div key={`d-${row}`} className="heatmap__weekday" aria-hidden="true" style={{ gridColumn: 1, gridRow: row + 2 }}>
                  {label}
                </div>
              ))}
              {weeks.map((week, col) =>
                week.map((cell, row) =>
                  cell ? (
                    <div
                      key={cell.date}
                      role="gridcell"
                      tabIndex={0}
                      className={`heatmap__cell heatmap__cell--l${cell.level}`}
                      style={{ gridColumn: col + 2, gridRow: row + 2 }}
                      aria-label={describe(cell)}
                      title={describe(cell)}
                      data-date={cell.date}
                      data-count={cell.count}
                      onMouseEnter={() => setHovered(cell)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered(cell)}
                      onBlur={() => setHovered(null)}
                    />
                  ) : (
                    <div key={`e-${col}-${row}`} className="heatmap__cell heatmap__cell--empty" style={{ gridColumn: col + 2, gridRow: row + 2 }} aria-hidden="true" />
                  ),
                ),
              )}
            </div>
          </div>

          <div className="heatmap-foot">
            <p className="heatmap-readout" aria-live="polite">
              {hovered ? describe(hovered) : 'Hover over a day to see its count.'}
            </p>
            <div className="heatmap-legend" aria-label="Colour scale: fewer to more complaints">
              <span>Less</span>
              {[0, 1, 2, 3, 4].map((level) => (
                <span key={level} className={`heatmap__cell heatmap__cell--l${level}`} aria-hidden="true" />
              ))}
              <span>More</span>
            </div>
          </div>
        </>
      ) : null}
    </Panel>
  );
}

// Exported for tests.
export const __test = { buildWeeks, levelFor, DAY_MS };
