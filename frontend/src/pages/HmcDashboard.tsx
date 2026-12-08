import { complaintReference } from '../lib/format';
import { useCallback, useEffect, useRef, useState } from 'react';

import { errorMessage } from '../api/client';
import { getComplaintHistoryApi, type ComplaintStatusHistoryItem } from '../api/staff';
import {
  escalateHmcComplaintApi,
  getHmcComplaintApi,
  getHmcComplaintsApi,
  getMyHmcGroupsApi,
  hmcGroupText,
  updateHmcComplaintStatusApi,
  type HmcComplaintDetail,
  type HmcComplaintItem,
  type HmcGroupSummary,
} from '../api/hmc';
import type { HandlingLevel } from '../types';
import { Alert, Button, EmptyState, PageHeader, Skeleton, StatusBadge } from '../components/ui';
import {
  FilterBar,
  FilterField,
  MetaLine,
  Pagination,
  SearchBox,
  Workspace,
  formatDate,
  formatDateTime,
  locationText,
} from '../components/workspace';
import { useDocumentTitle } from '../hooks/useMediaState';

const PAGE_SIZE = 20;
type SortOrder = 'newest' | 'oldest' | 'updated';
type LevelFilter = '' | HandlingLevel;

function readableStatus(status: string) {
  return status.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** "Escalated" badge text for a complaint the HMC member handed to Hostel staff. */
function LevelTag({ level }: { level: HandlingLevel }) {
  return level === 'staff' ? <span className="hmc-tag hmc-tag--escalated">Escalated</span> : null;
}

/**
 * Home page of an HMC (Hostel Management Committee) account: the Hostel complaints
 * of its wing pair(s), first in line. The member updates the status or escalates
 * to Hostel staff with a reason; escalated complaints stay visible read-only.
 */
export default function HmcDashboard() {
  useDocumentTitle('HMC Complaints');
  const [groups, setGroups] = useState<HmcGroupSummary[] | null>(null);
  const [groupsError, setGroupsError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortOrder>('newest');
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<HmcComplaintItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<HmcComplaintDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [history, setHistory] = useState<ComplaintStatusHistoryItem[]>([]);

  const [nextStatus, setNextStatus] = useState<'in_progress' | 'resolved'>('in_progress');
  const [remark, setRemark] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState<'status' | 'escalate' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const listRequest = useRef(0);
  const detailRequest = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    getMyHmcGroupsApi(controller.signal)
      .then((res) => setGroups(res.groups))
      .catch((err) => {
        if (!controller.signal.aborted) setGroupsError(errorMessage(err));
      });
    return () => controller.abort();
  }, []);

  const loadList = useCallback(async () => {
    const request = ++listRequest.current;
    setLoading(true);
    setListError(null);
    try {
      const res = await getHmcComplaintsApi({
        status: statusFilter || undefined,
        level: levelFilter || undefined,
        q: search || undefined,
        sort,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      if (request !== listRequest.current) return;
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      if (request === listRequest.current) setListError(errorMessage(err));
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [statusFilter, levelFilter, search, sort, page]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openComplaint = useCallback(async (id: number) => {
    const request = ++detailRequest.current;
    setSelectedId(id);
    setDetailLoading(true);
    setDetailError(null);
    setActionError(null);
    setActionMessage(null);
    setRemark('');
    setReason('');
    try {
      const [d, h] = await Promise.all([getHmcComplaintApi(id), getComplaintHistoryApi(id).catch(() => [])]);
      if (request !== detailRequest.current) return;
      setDetail(d);
      setHistory(h);
      setNextStatus(d.status === 'in_progress' ? 'resolved' : 'in_progress');
    } catch (err) {
      if (request === detailRequest.current) {
        setDetail(null);
        setDetailError(errorMessage(err));
      }
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  }, []);

  const afterAction = async (updated: HmcComplaintDetail, message: string | null) => {
    setDetail(updated);
    setActionMessage(message);
    setRemark('');
    setReason('');
    setNextStatus(updated.status === 'in_progress' ? 'resolved' : 'in_progress');
    setHistory(await getComplaintHistoryApi(updated.id).catch(() => history));
    void loadList();
  };

  const submitStatus = async () => {
    if (!detail || !remark.trim()) return;
    setSaving('status');
    setActionError(null);
    setActionMessage(null);
    try {
      const updated = await updateHmcComplaintStatusApi(detail.id, nextStatus, remark.trim());
      await afterAction(updated, `Status changed to ${readableStatus(updated.status).toLowerCase()}.`);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  const submitEscalation = async () => {
    if (!detail || reason.trim().length < 5) return;
    setSaving('escalate');
    setActionError(null);
    setActionMessage(null);
    try {
      const updated = await escalateHmcComplaintApi(detail.id, reason.trim());
      // The "Escalated to hostel staff" notice on the complaint already says what happened.
      await afterAction(updated, null);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  const filtersActive = Boolean(statusFilter || levelFilter || search || sort !== 'newest');
  const clearFilters = () => {
    setStatusFilter('');
    setLevelFilter('');
    setSearch('');
    setSort('newest');
    setPage(0);
  };

  const groupLine =
    groups === null
      ? null
      : groups.length === 0
      ? null
      : groups.map((g) => `${g.hostel_name} — ${hmcGroupText(g)}`).join('; ');

  const header = (
    <>
      <PageHeader
        eyebrow="Hostel Management Committee"
        title="HMC Complaints"
        actions={
          <Button size="sm" variant="secondary" icon="refresh" disabled={loading} onClick={() => void loadList()}>
            Refresh
          </Button>
        }
      />
      {groupLine && <MetaLine>{groupLine}</MetaLine>}
    </>
  );

  if (groupsError) {
    return (
      <div className="ws-page">
        {header}
        <Alert tone="error" title="Couldn't load your HMC groups">
          {groupsError}
        </Alert>
      </div>
    );
  }

  if (groups !== null && groups.length === 0) {
    return (
      <div className="ws-page">
        {header}
        <EmptyState icon="inbox" title="No wing pair is linked to this account yet">
          Hostel staff link each HMC account to its wing pair and floor. Ask your hostel supervisor to link this
          account; complaints will then appear here.
        </EmptyState>
      </div>
    );
  }

  const list = (
    <>
      <div className="ws-list-head">
        <span>{loading ? 'Loading…' : `${total ?? items.length} complaint(s) found`}</span>
      </div>
      {loading ? (
        <div className="ws-list-body" aria-label="Loading complaints">
          <Skeleton height={22} />
          <Skeleton height={22} />
          <Skeleton height={22} />
        </div>
      ) : listError ? (
        <div className="ws-list-body">
          <Alert tone="error" title="Couldn't load complaints">
            {listError}
          </Alert>
        </div>
      ) : items.length === 0 ? (
        <div className="ws-list-body">
          <EmptyState icon="search" title={filtersActive ? 'No matching complaints' : 'No complaints yet'}>
            {filtersActive ? 'No complaints found for this filter.' : 'New complaints for your wing pair will appear here.'}
          </EmptyState>
        </div>
      ) : (
        <table className="ws-table" aria-label="HMC complaints">
          <thead>
            <tr>
              <th scope="col">Complaint</th>
              <th scope="col">Status</th>
              <th scope="col">Submitted</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id} className={selectedId === c.id ? 'is-selected' : undefined}>
                <td>
                  <button type="button" className="ws-row-btn" onClick={() => void openComplaint(c.id)}>
                    <span className="ws-ref">{complaintReference(c.id)}</span> — {c.title}
                    <span className="ws-row-sub">{c.description_preview}</span>
                    <span className="ws-row-sub">
                      <strong>Location:</strong> {locationText(c)} {!c.is_public && '· Private'}
                    </span>
                  </button>
                </td>
                <td data-label="Status">
                  <StatusBadge status={c.status} /> <LevelTag level={c.handling_level} />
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

  const detailPanel =
    selectedId === null ? (
      <p className="ws-empty-detail">Select a complaint to see its details and actions.</p>
    ) : detailLoading ? (
      <div aria-label="Loading complaint details">
        <Skeleton height={24} />
        <Skeleton height={24} />
      </div>
    ) : detailError ? (
      <Alert tone="error" title="Couldn't load complaint">
        {detailError}
      </Alert>
    ) : detail ? (
      <div className="staff-detail">
        <h3 className="ws-detail__title">
          {complaintReference(detail.id)} — {detail.title}
        </h3>
        <div className="ws-detail__badges">
          <StatusBadge status={detail.status} /> <LevelTag level={detail.handling_level} />
        </div>
        {detail.handling_level === 'staff' && (
          <Alert tone="info" title="Escalated to hostel staff">
            {detail.escalation_reason ? `Reason: ${detail.escalation_reason}` : 'Hostel staff are handling this complaint.'}{' '}
            You can follow it here, but only hostel staff can change it now.
          </Alert>
        )}
        <p className="ws-detail__desc">{detail.description}</p>
        <dl className="ws-facts">
          <dt>Wing pair</dt>
          <dd>{detail.hmc_group_label ?? '—'}</dd>
          <dt>Location</dt>
          <dd>{locationText(detail)}</dd>
          <dt>Visibility</dt>
          <dd>{detail.is_public ? 'Public' : 'Private'}</dd>
          <dt>Submitted</dt>
          <dd>{formatDateTime(detail.created_at)}</dd>
          {detail.escalated_at && (
            <>
              <dt>Escalated</dt>
              <dd>{formatDateTime(detail.escalated_at)}</dd>
            </>
          )}
        </dl>

        {actionMessage && <Alert tone="info">{actionMessage}</Alert>}
        {actionError && <Alert tone="error">{actionError}</Alert>}

        {detail.can_act && detail.status !== 'resolved' && (
          <section className="ws-detail__section">
            <h3>Update status</h3>
            <form
              className="ws-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submitStatus();
              }}
            >
              <label htmlFor="hmc-next-status">New status</label>
              <select
                id="hmc-next-status"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as 'in_progress' | 'resolved')}
              >
                {detail.status === 'in_progress' ? (
                  <option value="resolved">Resolved</option>
                ) : (
                  <option value="in_progress">In progress</option>
                )}
              </select>
              <label htmlFor="hmc-remark">Remark (required)</label>
              <textarea
                id="hmc-remark"
                rows={3}
                maxLength={2000}
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="What was done, or what happens next"
              />
              <div>
                <Button type="submit" disabled={saving !== null || !remark.trim()} loading={saving === 'status'}>
                  Save status update
                </Button>
              </div>
            </form>
          </section>
        )}

        {detail.can_act && detail.status !== 'resolved' && (
          <section className="ws-detail__section">
            <h3>Escalate to hostel staff</h3>
            <p className="muted-note">If HMC cannot resolve this, hand it to the hostel supervisor.</p>
            <form
              className="ws-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submitEscalation();
              }}
            >
              <label htmlFor="hmc-escalation-reason">Reason (required)</label>
              <textarea
                id="hmc-escalation-reason"
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why HMC cannot resolve it"
              />
              <div>
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={saving !== null || reason.trim().length < 5}
                  loading={saving === 'escalate'}
                >
                  Escalate to hostel staff
                </Button>
              </div>
            </form>
          </section>
        )}

        {detail.can_act && detail.status === 'resolved' && (
          <p className="muted-note">This complaint is resolved. The student can reopen it within 7 days.</p>
        )}

        <section className="ws-detail__section">
          <h3>Status history</h3>
          {history.length === 0 ? (
            <p className="muted-note">No status history is available.</p>
          ) : (
            <ol className="ws-timeline">
              {history.map((event) => (
                <li key={event.id}>
                  <strong>{readableStatus(event.to_status)}</strong>
                  <small>{formatDateTime(event.created_at)}</small>
                  {event.remark && <p>{event.remark}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    ) : null;

  return (
    <div className="ws-page">
      {header}
      <FilterBar
        canClear={filtersActive}
        onClear={clearFilters}
        search={
          <SearchBox
            label="Search complaints"
            placeholder="Search by reference, title, description or location"
            value={search}
            onSearch={(next) => {
              setSearch(next);
              setPage(0);
            }}
          />
        }
      >
        <FilterField label="Status" htmlFor="hmc-status-filter">
          <select
            id="hmc-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All complaints</option>
            <option value="submitted">Submitted</option>
            <option value="in_progress">In progress</option>
            <option value="reopened">Reopened</option>
            <option value="resolved">Resolved</option>
          </select>
        </FilterField>
        <FilterField label="Handled by" htmlFor="hmc-level-filter">
          <select
            id="hmc-level-filter"
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value as LevelFilter);
              setPage(0);
            }}
          >
            <option value="">All</option>
            <option value="hmc">With HMC</option>
            <option value="staff">Escalated</option>
          </select>
        </FilterField>
        <FilterField label="Sort" htmlFor="hmc-sort">
          <select
            id="hmc-sort"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as SortOrder);
              setPage(0);
            }}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="updated">Recently updated</option>
          </select>
        </FilterField>
      </FilterBar>
      <Workspace list={list} detail={detailPanel} />
    </div>
  );
}
