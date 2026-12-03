/**
 * Shared building blocks for the staff and admin complaint workspaces, so both
 * roles read as one application: a compact stat row, one filter bar, a table,
 * pagination and a detail panel. Colours come from styles/tokens.css only.
 */
import React, { useEffect, useState } from 'react';
import { Button, Icon } from './ui';
import './workspace.css';

export interface Stat {
  label: string;
  value: React.ReactNode;
  /** Optional status key for the coloured marker (submitted, in_progress, ...). */
  tone?: string;
  testId?: string;
}

/** A single compact row of numbers; wraps on narrow screens. */
export function StatRow({ stats, label }: { stats: Stat[]; label: string }) {
  return (
    <section className="ws-stats" aria-label={label}>
      {stats.map((s) => (
        <div className="ws-stat" key={s.label} data-testid={s.testId}>
          <span className="ws-stat__label">
            {s.tone ? <span className={`ws-stat__dot ws-stat__dot--${s.tone}`} aria-hidden="true" /> : null}
            {s.label}
          </span>
          <span className="ws-stat__value">{s.value}</span>
        </div>
      ))}
    </section>
  );
}

/** Search box that reports its value after the user pauses typing. */
export function SearchBox({
  value,
  onSearch,
  placeholder,
  label,
}: {
  value: string;
  onSearch: (next: string) => void;
  placeholder: string;
  label: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (draft === value) return;
    const id = window.setTimeout(() => onSearch(draft.trim()), 350);
    return () => window.clearTimeout(id);
    // onSearch is intentionally not a dependency: callers pass inline setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, value]);
  return (
    <div className="ws-search">
      <Icon name="search" size={18} />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={draft}
        maxLength={100}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSearch(draft.trim());
          }
        }}
      />
    </div>
  );
}

/** The filter toolbar: search on top, compact selects below, "Clear filters" at the end. */
export function FilterBar({
  search,
  children,
  onClear,
  canClear,
}: {
  search: React.ReactNode;
  children: React.ReactNode;
  onClear: () => void;
  canClear: boolean;
}) {
  return (
    <div className="ws-filters" role="search">
      {search}
      <div className="ws-filters__row">
        {children}
        <Button size="sm" variant="ghost" onClick={onClear} disabled={!canClear}>
          Clear filters
        </Button>
      </div>
    </div>
  );
}

/** A labelled compact select or date input inside the filter bar. */
export function FilterField({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <label className="ws-field" htmlFor={htmlFor}>
      <span className="ws-field__label">{label}</span>
      {children}
    </label>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  loading,
  onPage,
  label,
}: {
  page: number;
  pageSize: number;
  total: number;
  loading: boolean;
  onPage: (next: number) => void;
  label: string;
}) {
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  return (
    <nav className="ws-pagination" aria-label={label}>
      <span>
        Page {page + 1} of {pages}
      </span>
      <Button size="sm" variant="secondary" disabled={page === 0 || loading} onClick={() => onPage(Math.max(0, page - 1))}>
        Previous
      </Button>
      <Button size="sm" variant="secondary" disabled={loading || (page + 1) * pageSize >= total} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  );
}

/** Table on the left, selected item on the right (stacked below on narrow screens). */
export function Workspace({ list, detail }: { list: React.ReactNode; detail: React.ReactNode }) {
  return (
    <div className="ws-split">
      <div className="ws-split__list">{list}</div>
      <aside className="ws-split__detail" aria-label="Selected complaint">
        {detail}
      </aside>
    </div>
  );
}

/** Small "Department · Hostels" line under a page title. */
export function MetaLine({ children }: { children: React.ReactNode }) {
  return <p className="ws-meta">{children}</p>;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export function locationText(parts: { hostel?: string | null; wing?: string | null; floor?: string | null }): string {
  return [parts.hostel, parts.wing, parts.floor].filter(Boolean).join(', ');
}
