import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getAdminComplaintApi,
  getAdminComplaintsApi,
  type AdminComplaintDetail,
  type AdminComplaintListItem,
  type AdminComplaintQuery,
} from '../api/admin';
import { getComplaintHistoryApi, type ComplaintStatusHistoryItem } from '../api/staff';
import { getDepartmentsApi } from '../api/departments';
import { getHostelLocationsApi } from '../api/locations';
import { errorMessage } from '../api/client';
import type { Department, HostelNode } from '../types';
import { Alert, Button, EmptyState, PageHeader, Skeleton, StatusBadge } from '../components/ui';
import {
  FilterBar,
  FilterField,
  Pagination,
  SearchBox,
  Workspace,
  formatDate,
  formatDateTime,
  locationText,
} from '../components/workspace';
import { useDocumentTitle } from '../hooks/useMediaState';
import { statusLabel, complaintReference } from '../lib/format';

const PAGE_SIZE = 20;
type SortOrder = 'newest' | 'oldest' | 'updated';

const EMPTY = {
  q: '',
  status: '',
  department: '',
  hostel: '',
  visibility: '' as '' | 'private' | 'public',
  dateFrom: '',
  dateTo: '',
  sort: 'newest' as SortOrder,
};

export default function AdminComplaintsPage() {
  useDocumentTitle('Complaints');
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<AdminComplaintListItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [hostels, setHostels] = useState<HostelNode[]>([]);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AdminComplaintDetail | null>(null);
  const [history, setHistory] = useState<ComplaintStatusHistoryItem[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const listRequest = useRef(0);
  const detailRequest = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    getDepartmentsApi(controller.signal).then(setDepartments).catch(() => undefined);
    getHostelLocationsApi(controller.signal).then(setHostels).catch(() => undefined);
    return () => controller.abort();
  }, []);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const id = ++listRequest.current;
      setLoading(true);
      setError(null);
      const query: AdminComplaintQuery = {
        q: filters.q || undefined,
        status: filters.status || undefined,
        department_id: filters.department ? Number(filters.department) : undefined,
        hostel_id: filters.hostel ? Number(filters.hostel) : undefined,
        visibility: filters.visibility || undefined,
        date_from: filters.dateFrom || undefined,
        date_to: filters.dateTo || undefined,
        sort: filters.sort,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      };
      try {
        const result = await getAdminComplaintsApi(query, signal);
        if (signal?.aborted || id !== listRequest.current) return;
        setRows(result.items);
        setTotal(result.total);
      } catch (err) {
        if (signal?.aborted || id !== listRequest.current) return;
        setError(errorMessage(err));
      } finally {
        if (!signal?.aborted && id === listRequest.current) setLoading(false);
      }
    },
    [filters, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function open(id: number) {
    const req = ++detailRequest.current;
    setSelectedId(id);
    setDetail(null);
    setHistory([]);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const [d, h] = await Promise.all([getAdminComplaintApi(id), getComplaintHistoryApi(id).catch(() => [])]);
      if (req !== detailRequest.current) return;
      setDetail(d);
      setHistory(h);
    } catch (err) {
      if (req !== detailRequest.current) return;
      setDetailError(errorMessage(err));
    } finally {
      if (req === detailRequest.current) setDetailLoading(false);
    }
  }

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(0);
  };
  const filtersActive = JSON.stringify(filters) !== JSON.stringify(EMPTY);

  const list = (
    <>
      <div className="ws-list-head">
        <span>{loading ? 'Loading…' : total === null ? `${rows.length} complaint(s) loaded` : `${total} complaint(s) found`}</span>
      </div>
      {loading ? (
        <div className="ws-list-body" aria-label="Loading complaints">
          <Skeleton height={22} />
          <Skeleton height={22} />
          <Skeleton height={22} />
        </div>
      ) : error ? (
        <div className="ws-list-body">
          <Alert tone="error" title="Couldn't load complaints">
            {error}
            <div className="mt-4">
              <Button size="sm" variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          </Alert>
        </div>
      ) : rows.length === 0 ? (
        <div className="ws-list-body">
          <EmptyState icon="search" title={filtersActive ? 'No matching complaints' : 'No complaints yet'}>
            {filtersActive ? 'Try a different search or clear the filters.' : 'Complaints from every department appear here.'}
          </EmptyState>
        </div>
      ) : (
        <table className="ws-table" aria-label="All complaints">
          <thead>
            <tr>
              <th scope="col">Complaint</th>
              <th scope="col">Department</th>
              <th scope="col">Status</th>
              <th scope="col">Submitted</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className={selectedId === c.id ? 'is-selected' : undefined}>
                <td>
                  <button type="button" className="ws-row-btn" onClick={() => void open(c.id)}>
                    <span className="ws-ref">{complaintReference(c.id)}</span> — {c.title}
                    <span className="ws-row-sub">
                      {c.student_name}
                      {locationText(c) ? ` · ${locationText(c)}` : ''}
                    </span>
                  </button>
                </td>
                <td data-label="Department">{c.department_name}</td>
                <td data-label="Status">
                  <StatusBadge status={c.status} />
                </td>
                <td data-label="Submitted" className="ws-nowrap ws-muted">
                  {formatDate(c.created_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {total !== null ? (
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} loading={loading} onPage={setPage} label="Complaint pagination" />
      ) : null}
    </>
  );

  const detailView =
    selectedId === null ? (
      <p className="ws-empty-detail">Select a complaint to see its details and history.</p>
    ) : detailLoading ? (
      <div aria-label="Loading complaint details">
        <Skeleton height={24} />
        <Skeleton height={24} />
        <Skeleton height={24} />
      </div>
    ) : detailError ? (
      <Alert tone="error" title="Couldn't load complaint">
        {detailError}
      </Alert>
    ) : detail ? (
      <div>
        <h2 className="ws-detail__title">
          {complaintReference(detail.id)} — {detail.title}
        </h2>
        <div className="ws-detail__badges">
          <StatusBadge status={detail.status} />
          <span className="status">{detail.is_public ? 'Public' : 'Private'}</span>
        </div>
        <p className="ws-detail__desc">{detail.description}</p>
        <dl className="ws-facts">
          <dt>Student</dt>
          <dd>
            {detail.student_name} <span className="ws-muted">({detail.student_email})</span>
          </dd>
          <dt>Department</dt>
          <dd>{detail.department_name}</dd>
          {locationText(detail) ? (
            <>
              <dt>Location</dt>
              <dd>{locationText(detail)}</dd>
            </>
          ) : null}
          <dt>Submitted</dt>
          <dd>{formatDateTime(detail.created_at)}</dd>
          <dt>Last updated</dt>
          <dd>{formatDateTime(detail.updated_at)}</dd>
          {detail.resolved_at ? (
            <>
              <dt>Resolved</dt>
              <dd>{formatDateTime(detail.resolved_at)}</dd>
            </>
          ) : null}
          {detail.reopen_count > 0 ? (
            <>
              <dt>Reopened</dt>
              <dd>{detail.reopen_count} time(s)</dd>
            </>
          ) : null}
          {detail.hmc_group_label ? (
            <>
              <dt>Handled by</dt>
              <dd>
                {detail.handling_level === 'hmc'
                  ? `HMC — ${detail.hmc_group_label}`
                  : detail.escalated_at
                  ? `Hostel staff (escalated by HMC${detail.escalation_reason ? `: ${detail.escalation_reason}` : ''})`
                  : 'Hostel staff'}
              </dd>
            </>
          ) : null}
        </dl>
        <section className="ws-detail__section">
          <h3>Status history</h3>
          {history.length === 0 ? (
            <p className="muted-note">No status history is available.</p>
          ) : (
            <ol className="ws-timeline">
              {history.map((event) => (
                <li key={event.id}>
                  <strong>{statusLabel(event.to_status)}</strong>
                  <small>{formatDateTime(event.created_at)}</small>
                  {event.remark && <p>{event.remark}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>
        <p className="muted-note mt-4">Status changes are made by the department's staff.</p>
      </div>
    ) : null;

  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Administration"
        title="Complaints"
        actions={
          <Button size="sm" variant="secondary" icon="refresh" disabled={loading} onClick={() => void load()}>
            Refresh
          </Button>
        }
      />
      <FilterBar
        canClear={filtersActive}
        onClear={() => {
          setFilters(EMPTY);
          setPage(0);
        }}
        search={
          <SearchBox
            label="Search complaints"
            placeholder="Search by reference, title, description, location, student name or email"
            value={filters.q}
            onSearch={(next) => set('q', next)}
          />
        }
      >
        <FilterField label="Status" htmlFor="admin-status">
          <select id="admin-status" value={filters.status} onChange={(e) => set('status', e.target.value)}>
            <option value="">All statuses</option>
            <option value="submitted">Submitted</option>
            <option value="in_progress">In progress</option>
            <option value="reopened">Reopened</option>
            <option value="resolved">Resolved</option>
          </select>
        </FilterField>
        <FilterField label="Department" htmlFor="admin-department">
          <select id="admin-department" value={filters.department} onChange={(e) => set('department', e.target.value)}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </FilterField>
        {hostels.length > 0 ? (
          <FilterField label="Hostel" htmlFor="admin-hostel">
            <select id="admin-hostel" value={filters.hostel} onChange={(e) => set('hostel', e.target.value)}>
              <option value="">All locations</option>
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </FilterField>
        ) : null}
        <FilterField label="Visibility" htmlFor="admin-visibility">
          <select
            id="admin-visibility"
            value={filters.visibility}
            onChange={(e) => set('visibility', e.target.value as '' | 'private' | 'public')}
          >
            <option value="">Public and private</option>
            <option value="private">Private</option>
            <option value="public">Public</option>
          </select>
        </FilterField>
        <FilterField label="From" htmlFor="admin-from">
          <input
            id="admin-from"
            type="date"
            value={filters.dateFrom}
            max={filters.dateTo || undefined}
            onChange={(e) => set('dateFrom', e.target.value)}
          />
        </FilterField>
        <FilterField label="To" htmlFor="admin-to">
          <input
            id="admin-to"
            type="date"
            value={filters.dateTo}
            min={filters.dateFrom || undefined}
            onChange={(e) => set('dateTo', e.target.value)}
          />
        </FilterField>
        <FilterField label="Sort" htmlFor="admin-sort">
          <select id="admin-sort" value={filters.sort} onChange={(e) => set('sort', e.target.value as SortOrder)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="updated">Recently updated</option>
          </select>
        </FilterField>
      </FilterBar>
      <Workspace list={list} detail={detailView} />
    </div>
  );
}
