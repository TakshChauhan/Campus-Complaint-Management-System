import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import { getDepartmentsApi } from '../api/departments';
import { ApiClientError, errorMessage } from '../api/client';

import {
  getStaffComplaintsApi,
  getStaffComplaintApi,
  getComplaintHistoryApi,
  updateStaffComplaintStatusApi,
  getStaffResidencesApi,
  decideStaffResidenceApi,
  getMyHostelScopeApi,
  type StaffHostelScope,
  type StaffComplaintQueueItem,
  type StaffComplaintDetail,
  type ComplaintStatusHistoryItem,
  type StaffComplaintStatus,
  type StaffResidenceItem,
  type ResidenceStatus,
} from '../api/staff';

import type { Department } from '../types';

import {
  Alert,
  Button,
  EmptyState,
  PageHeader,
  Panel,
  Skeleton,
  StatusBadge,
} from '../components/ui';
import {
  FilterBar,
  FilterField,
  MetaLine,
  Pagination,
  SearchBox,
  StatRow,
  Workspace,
  formatDate,
  formatDateTime,
} from '../components/workspace';
import { Link } from '../lib/router';

import { ComplaintComments } from '../components/ComplaintComments';
import { useDocumentTitle } from '../hooks/useMediaState';

type ComplaintFilter = 'all' | StaffComplaintStatus;
type SortOrder = 'newest' | 'oldest' | 'updated';
const STAT_STATUSES: StaffComplaintStatus[] = ['submitted', 'in_progress', 'reopened', 'resolved'];

const PAGE_SIZE = 20;

const complaintFilters: { label: string; value: ComplaintFilter }[] = [
  { label: 'All complaints', value: 'all' },
  { label: 'Submitted', value: 'submitted' },
  { label: 'In progress', value: 'in_progress' },
  { label: 'Resolved', value: 'resolved' },
  { label: 'Reopened', value: 'reopened' },
  { label: 'Rejected', value: 'rejected' },
];

const residenceFilters: { label: string; value: ResidenceStatus }[] = [
  { label: 'Pending verification', value: 'pending' },
  { label: 'Verified', value: 'verified' },
  { label: 'Rejected', value: 'rejected' },
];

function readableStatus(status: string) {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Same date style as the table and the admin views (e.g. "29 Nov, 8:10 pm"). */
function readableDate(value: string | null | undefined) {
  return formatDateTime(value);
}

type ScopeState =
  | { status: 'loading' }
  | { status: 'ready'; scope: StaffHostelScope }
  | { status: 'error'; message: string };

// S4-04 returns 404 (not 403) for complaints and residences outside the
// caller's assigned hostels, so the dashboard explains that case in words.
const OUT_OF_SCOPE_COMPLAINT =
  'This complaint is not in your assigned hostels, or it no longer exists. Refresh the queue.';
const OUT_OF_SCOPE_RESIDENCE =
  'This residence declaration is not in your assigned hostels any more. The queue has been refreshed.';

function isNotFound(error: unknown) {
  return error instanceof ApiClientError && error.status === 404;
}

function joinNames(names: string[]) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function queueLocation(complaint: StaffComplaintQueueItem) {
  return (
    [complaint.hostel, complaint.wing, complaint.floor]
      .filter(Boolean)
      .join(', ') || '—'
  );
}

export default function StaffDashboard({ view = 'complaints' }: { view?: 'complaints' | 'residences' } = {}) {
  useDocumentTitle('Staff dashboard');

  const { user } = useAuth();
  const complaintRequestId = useRef(0);
  const detailRequestId = useRef(0);

  // Department information
  const [department, setDepartment] = useState<Department | null>(null);

  // Sprint 2: complaint queue
  const [complaintFilter, setComplaintFilter] =
    useState<ComplaintFilter>('all');
  const [complaintPage, setComplaintPage] = useState(0);
  // Sprint 4 S4-14: the caller's own hostel scope; the hostel filter
  // (Hostel staff only, S3-24) lists only these hostels.
  const [scopeState, setScopeState] = useState<ScopeState>({
    status: 'loading',
  });
  const [hostelFilter, setHostelFilter] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<SortOrder>('newest');
  const [statCounts, setStatCounts] = useState<Partial<Record<StaffComplaintStatus, number>> | null>(null);
  const [statsVersion, setStatsVersion] = useState(0);
  const [complaints, setComplaints] = useState<StaffComplaintQueueItem[]>([]);
  const [complaintTotal, setComplaintTotal] = useState<number | null>(null);
  const [complaintLoading, setComplaintLoading] = useState(true);
  const [complaintError, setComplaintError] = useState<string | null>(null);

  // Sprint 2: complaint detail and status history
  const [selectedComplaintId, setSelectedComplaintId] =
    useState<number | null>(null);
  const [complaintDetail, setComplaintDetail] =
    useState<StaffComplaintDetail | null>(null);
  const [complaintDetailLoading, setComplaintDetailLoading] = useState(false);
  const [complaintDetailError, setComplaintDetailError] =
    useState<string | null>(null);
  const [history, setHistory] = useState<ComplaintStatusHistoryItem[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [nextStatus, setNextStatus] =
    useState<'in_progress' | 'resolved' | 'rejected'>('in_progress');
  const [complaintRemark, setComplaintRemark] = useState('');
  const [complaintSaving, setComplaintSaving] = useState(false);
  const [complaintActionMessage, setComplaintActionMessage] =
    useState<string | null>(null);
  const [complaintActionError, setComplaintActionError] =
    useState<string | null>(null);

  // Sprint 3 S3-23: residence verification queue
  const [residenceStatus, setResidenceStatus] =
    useState<ResidenceStatus>('pending');
  const [residencePage, setResidencePage] = useState(0);
  const [residences, setResidences] = useState<StaffResidenceItem[]>([]);
  const [residenceTotal, setResidenceTotal] = useState<number | null>(null);
  const [residenceLoading, setResidenceLoading] = useState(false);
  const [residenceError, setResidenceError] = useState<string | null>(null);
  const [residenceRemarks, setResidenceRemarks] = useState<
    Record<number, string>
  >({});
  const [residenceSavingId, setResidenceSavingId] = useState<number | null>(
    null,
  );
  const [residenceActionError, setResidenceActionError] =
    useState<string | null>(null);
  const [residenceMessage, setResidenceMessage] = useState<string | null>(null);

  const scope = scopeState.status === 'ready' ? scopeState.scope : null;

  // Matches the backend rule: only Hostel-department staff may review residences.
  // The hostel filter and queue location are shown to the same staff. The
  // scope route is authoritative; the department name is the fallback while
  // it loads or if it fails.
  const isHostelStaff = scope
    ? scope.hostel_scoped
    : user?.role === 'staff' &&
      department?.name.trim().toLowerCase() === 'hostel';
  const hostels = scope?.hostel_scoped ? scope.hostels : [];
  // S4-14: Hostel staff with no assigned hostels see an empty state instead
  // of queues (the backend would return nothing for them anyway).
  const hasNoHostels = Boolean(scope?.hostel_scoped && hostels.length === 0);
  const scopeReady = scopeState.status !== 'loading';

  // Load the staff member's department label.
  useEffect(() => {
    if (!user) return;

    const controller = new AbortController();

    getDepartmentsApi(controller.signal)
      .then((departments) => {
        if (controller.signal.aborted) return;

        setDepartment(
          user.department_id
            ? departments.find((item) => item.id === user.department_id) ??
                null
            : null,
        );
      })
      .catch(() => {
        // The dashboard remains usable if department labels cannot be loaded.
      });

    return () => controller.abort();
  }, [user?.department_id]);

  // Sprint 4 S4-14: load the hostels this staff member covers.
  const loadScope = useCallback(async (signal?: AbortSignal) => {
    setScopeState({ status: 'loading' });

    try {
      const result = await getMyHostelScopeApi(signal);
      if (signal?.aborted) return;

      setScopeState({ status: 'ready', scope: result });
      // Drop a hostel filter that is no longer in the caller's scope.
      setHostelFilter((current) =>
        current !== null && result.hostels.some((h) => h.id === current)
          ? current
          : null,
      );
    } catch (error) {
      if (signal?.aborted) return;
      setScopeState({ status: 'error', message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    if (!user) return;

    const controller = new AbortController();
    void loadScope(controller.signal);

    return () => controller.abort();
  }, [user?.id, loadScope]);

  // Load complaint queue.
  const loadComplaints = useCallback(
    async (signal?: AbortSignal) => {
      // Wait for the scope so the queue never flashes out-of-scope filters,
      // and skip it entirely for Hostel staff without hostels.
      if (!scopeReady || hasNoHostels) return;

      const requestId = ++complaintRequestId.current;

      setComplaintLoading(true);
      setComplaintError(null);

      try {
        const result = await getStaffComplaintsApi(
          {
            status:
              complaintFilter === 'all' ? undefined : complaintFilter,
            hostel_id: hostelFilter ?? undefined,
            q: search || undefined,
            date_from: dateFrom || undefined,
            date_to: dateTo || undefined,
            sort,
            limit: PAGE_SIZE,
            offset: complaintPage * PAGE_SIZE,
          },
          signal,
        );

        // Ignore stale or cancelled requests.
        if (
          signal?.aborted ||
          requestId !== complaintRequestId.current
        ) {
          return;
        }

        setComplaints(result.items);
        setComplaintTotal(result.total);
      } catch (error) {
        if (
          signal?.aborted ||
          requestId !== complaintRequestId.current
        ) {
          return;
        }

        setComplaintError(errorMessage(error));
      } finally {
        if (
          !signal?.aborted &&
          requestId === complaintRequestId.current
        ) {
          setComplaintLoading(false);
        }
      }
    },
    [complaintFilter, hostelFilter, complaintPage, scopeReady, hasNoHostels, search, dateFrom, dateTo, sort],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadComplaints(controller.signal);

    return () => controller.abort();
  }, [loadComplaints]);

  // Status counts for the stat row: department totals within the staff member's
  // scope (not narrowed by the search), one small request per status.
  useEffect(() => {
    if (view !== 'complaints' || !scopeReady || hasNoHostels) return;
    const controller = new AbortController();
    Promise.all(
      STAT_STATUSES.map((status) =>
        getStaffComplaintsApi({ status, limit: 1, offset: 0 }, controller.signal).then((page) => [status, page.total] as const),
      ),
    )
      .then((pairs) => {
        if (controller.signal.aborted) return;
        setStatCounts(Object.fromEntries(pairs.map(([k, v]) => [k, v ?? 0])));
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatCounts(null);
      });
    return () => controller.abort();
  }, [view, scopeReady, hasNoHostels, statsVersion]);

  const filtersActive =
    complaintFilter !== 'all' || hostelFilter !== null || search !== '' || dateFrom !== '' || dateTo !== '' || sort !== 'newest';

  function clearFilters() {
    setComplaintFilter('all');
    setHostelFilter(null);
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setSort('newest');
    setComplaintPage(0);
  }

  // Load Sprint 3 residence queue.
  const loadResidences = useCallback(
    async (signal?: AbortSignal) => {
      if (view !== 'residences' || !isHostelStaff || !scopeReady || hasNoHostels) return;

      setResidenceLoading(true);
      setResidenceError(null);

      try {
        const result = await getStaffResidencesApi(
          {
            status: residenceStatus,
            limit: PAGE_SIZE,
            offset: residencePage * PAGE_SIZE,
          },
          signal,
        );

        if (signal?.aborted) return;

        setResidences(result.items);
        setResidenceTotal(result.total);
      } catch (error) {
        if (signal?.aborted) return;
        setResidenceError(errorMessage(error));
      } finally {
        if (!signal?.aborted) setResidenceLoading(false);
      }
    },
    [view, isHostelStaff, scopeReady, hasNoHostels, residenceStatus, residencePage],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadResidences(controller.signal);

    return () => controller.abort();
  }, [loadResidences]);

  // Open a complaint and retrieve its status history.
  async function openComplaint(id: number) {
    const requestId = ++detailRequestId.current;

    setSelectedComplaintId(id);
    setComplaintDetail(null);
    setHistory([]);
    setHistoryError(null);
    setComplaintDetailError(null);
    setComplaintActionError(null);
    setComplaintActionMessage(null);
    setComplaintRemark('');
    setComplaintDetailLoading(true);

    try {
      const detail = await getStaffComplaintApi(id);

      // Ignore a response if another complaint was selected afterward.
      if (requestId !== detailRequestId.current) return;

      setComplaintDetail(detail);
      setNextStatus(
        detail.status === 'in_progress' ? 'resolved' : 'in_progress',
      );

      try {
        const events = await getComplaintHistoryApi(id);

        if (requestId !== detailRequestId.current) return;

        setHistory(events);
      } catch (error) {
        if (requestId !== detailRequestId.current) return;

        setHistoryError(errorMessage(error));
      }
    } catch (error) {
      if (requestId !== detailRequestId.current) return;

      setComplaintDetailError(
        isNotFound(error) ? OUT_OF_SCOPE_COMPLAINT : errorMessage(error),
      );
    } finally {
      // Only the most recent request may stop the loading indicator.
      if (requestId === detailRequestId.current) {
        setComplaintDetailLoading(false);
      }
    }
  }

  // Update complaint status, including rejection.
  async function submitComplaintStatus() {
    if (!complaintDetail) return;

    const trimmedRemark = complaintRemark.trim();

    if (!trimmedRemark) {
      setComplaintActionError(
        nextStatus === 'rejected'
          ? 'Please enter a reason for rejecting this complaint.'
          : 'Please enter a remark before updating status.',
      );
      return;
    }

    if (trimmedRemark.length > 2000) {
      setComplaintActionError('The remark must be 2000 characters or fewer.');
      return;
    }

    if (
      nextStatus === 'rejected' &&
      !window.confirm(
        'Are you sure you want to reject this complaint? This action cannot be undone.',
      )
    ) {
      return;
    }

    setComplaintSaving(true);
    setComplaintActionError(null);
    setComplaintActionMessage(null);

    try {
      const updated = await updateStaffComplaintStatusApi(
        complaintDetail.id,
        nextStatus,
        trimmedRemark,
      );

      setComplaintDetail(updated);
      setNextStatus(
        updated.status === 'in_progress' ? 'resolved' : 'in_progress',
      );
      setComplaintRemark('');

      setComplaintActionMessage(
        nextStatus === 'rejected'
          ? 'Complaint rejected successfully.'
          : 'Complaint status updated successfully.',
      );
      setStatsVersion((v) => v + 1);


      await loadComplaints();

      try {
        const events = await getComplaintHistoryApi(updated.id);
        setHistory(events);
        setHistoryError(null);
      } catch (error) {
        setHistoryError(errorMessage(error));
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 501) {
        setComplaintActionError(
          'Status updates are not available yet because the backend service is not ready.',
        );
      } else if (isNotFound(error)) {
        setComplaintActionError(OUT_OF_SCOPE_COMPLAINT);
        await loadComplaints();
      } else {
        setComplaintActionError(errorMessage(error));
      }
    } finally {
      setComplaintSaving(false);
    }
  }

  // Sprint 3 S3-23: approve or reject a residence declaration.
  async function submitResidenceDecision(
    residence: StaffResidenceItem,
    decision: 'approve' | 'reject',
  ) {
    const trimmedRemark = (residenceRemarks[residence.id] ?? '').trim();

    if (decision === 'reject' && !trimmedRemark) {
      setResidenceActionError(
        'A remark is required when rejecting a residence declaration.',
      );
      return;
    }

    if (trimmedRemark.length > 2000) {
      setResidenceActionError('The remark must be 2000 characters or fewer.');
      return;
    }

    setResidenceSavingId(residence.id);
    setResidenceActionError(null);
    setResidenceMessage(null);

    try {
      await decideStaffResidenceApi(residence.id, {
        decision,
        ...(trimmedRemark ? { remark: trimmedRemark } : {}),
      });

      setResidenceMessage(
        `Residence declaration for ${residence.student_name} ${
          decision === 'approve' ? 'approved' : 'rejected'
        }.`,
      );

      setResidenceRemarks((prev) => ({ ...prev, [residence.id]: '' }));
      await loadResidences();
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 409) {
        setResidenceActionError(
          'This residence request has already been decided. Refresh the queue.',
        );
      } else if (isNotFound(error)) {
        setResidenceActionError(OUT_OF_SCOPE_RESIDENCE);
        await loadResidences();
      } else {
        setResidenceActionError(errorMessage(error));
      }
    } finally {
      setResidenceSavingId(null);
    }
  }

  if (!user) return null;

  const departmentName =
    department?.name ?? (user.department_id ? `Department #${user.department_id}` : 'No department assigned');

  const header = (
    <div>
      <PageHeader
        title={view === 'residences' ? 'Residence requests' : 'Complaints'}
        description={
          isHostelStaff && hostels.length > 0
            ? `Complaints and residence declarations for ${joinNames(hostels.map((h) => h.name))}.`
            : undefined
        }
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon="refresh"
            disabled={hasNoHostels || (view === 'residences' ? residenceLoading : complaintLoading)}
            onClick={() => {
              if (view === 'residences') void loadResidences();
              else {
                void loadComplaints();
                setStatsVersion((v) => v + 1);
              }
            }}
          >
            Refresh
          </Button>
        }
      />
      <MetaLine>
        <span>
          <strong>Department:</strong> {departmentName}
        </span>
        {isHostelStaff && scope ? (
          <span>
            <strong>Assigned hostels:</strong> {hostels.length > 0 ? hostels.map((h) => h.name).join(', ') : 'None assigned'}
          </span>
        ) : null}
      </MetaLine>
    </div>
  );


  const scopeAlert =
    scopeState.status === 'error' ? (
      <Alert
        tone="warning"
        title="Couldn't load your assigned hostels"
        action={
          <Button size="sm" variant="secondary" onClick={() => void loadScope()}>
            Try again
          </Button>
        }
      >
        {scopeState.message} Your queues still show only what you are allowed to see, but the hostel filter is unavailable.
      </Alert>
    ) : null;

  const noHostels = (
    <EmptyState icon="inbox" title="No hostels assigned to you yet">
      You are in the Hostel department, but no hostels are assigned to your account, so there are no complaints or
      residence declarations for you to review. Ask an administrator to assign your hostels.
    </EmptyState>
  );

  if (view === 'residences') {
    return (
      <div className="ws-page">
        {header}
        {scopeAlert}
        {!isHostelStaff && scopeReady ? (
          <EmptyState icon="shield" title="Residence verification is for Hostel staff">
            Only Hostel department staff review student residence declarations.
          </EmptyState>
        ) : (
          <Panel title="Residence verification queue">
            <div className="ws-filters__row mb-4">
              <FilterField label="Status" htmlFor="residence-status-filter">
                <select
                  id="residence-status-filter"
                  aria-label="Filter residence requests by status"
                  value={residenceStatus}
                  disabled={hasNoHostels}
                  onChange={(event) => {
                    setResidenceStatus(event.target.value as ResidenceStatus);
                    setResidencePage(0);
                    setResidenceMessage(null);
                    setResidenceActionError(null);
                  }}
                >
                  {residenceFilters.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </FilterField>
            </div>

            {hasNoHostels ? (
              <p className="muted-note">Residence declarations appear here once a hostel is assigned to you.</p>
            ) : (
              <>
                {residenceMessage && (
                  <Alert tone="info" title="Decision submitted">
                    {residenceMessage}
                  </Alert>
                )}
                {residenceActionError && (
                  <Alert tone="error" title="Could not submit decision">
                    {residenceActionError}
                  </Alert>
                )}

                {residenceLoading ? (
                  <div aria-label="Loading residence requests">
                    <Skeleton height={22} />
                    <Skeleton height={22} />
                    <Skeleton height={22} />
                  </div>
                ) : residenceError ? (
                  <Alert tone="error" title="Couldn't load residence requests">
                    {residenceError}
                    <div className="mt-4">
                      <Button size="sm" variant="secondary" onClick={() => void loadResidences()}>
                        Try again
                      </Button>
                    </div>
                  </Alert>
                ) : residences.length === 0 ? (
                  <p className="muted-note">No residence declarations found for this status.</p>
                ) : (
                  <>
                    <p className="muted-note">
                      {residenceTotal === null
                        ? `${residences.length} declaration(s) loaded`
                        : `${residenceTotal} declaration(s) found`}
                    </p>
                    <div className="staff-residence-list">
                      {residences.map((residence) => (
                        <article className="staff-residence-item" key={residence.id}>
                          <div className="staff-residence-heading">
                            <h3>
                              {residence.student_name || 'Student'} — Residence declaration #{residence.id}
                            </h3>
                            <StatusBadge status={residence.status} />
                          </div>
                          <dl className="ws-facts">
                            <dt>Email</dt>
                            <dd>{residence.student_email}</dd>
                            <dt>Residence</dt>
                            <dd>
                              <span>{residence.hostel}</span>, <span>{residence.wing}</span>, <span>{residence.floor}</span>
                            </dd>
                            <dt>Submitted</dt>
                            <dd>{readableDate(residence.submitted_at)}</dd>
                            {residence.decided_at ? (
                              <>
                                <dt>Decided</dt>
                                <dd>{readableDate(residence.decided_at)}</dd>
                              </>
                            ) : null}
                            {residence.remark ? (
                              <>
                                <dt>Previous remark</dt>
                                <dd>{residence.remark}</dd>
                              </>
                            ) : null}
                          </dl>

                          {residence.status === 'pending' ? (
                            <div className="ws-form mt-4">
                              <label htmlFor={`residence-remark-${residence.id}`}>Remark (required for rejection)</label>
                              <textarea
                                id={`residence-remark-${residence.id}`}
                                rows={2}
                                maxLength={2000}
                                value={residenceRemarks[residence.id] ?? ''}
                                onChange={(event) => {
                                  const { value } = event.target;
                                  setResidenceRemarks((prev) => ({ ...prev, [residence.id]: value }));
                                  setResidenceActionError(null);
                                }}
                                placeholder="Reason, if rejecting"
                                disabled={residenceSavingId !== null}
                              />
                              <div className="ws-filters__row">
                                <Button
                                  size="sm"
                                  disabled={residenceSavingId !== null}
                                  loading={residenceSavingId === residence.id}
                                  onClick={() => void submitResidenceDecision(residence, 'approve')}
                                >
                                  Approve residence
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={residenceSavingId !== null}
                                  loading={residenceSavingId === residence.id}
                                  onClick={() => void submitResidenceDecision(residence, 'reject')}
                                >
                                  Reject residence
                                </Button>
                              </div>
                            </div>
                          ) : null}
                        </article>
                      ))}
                    </div>
                    {residenceTotal !== null ? (
                      <Pagination
                        page={residencePage}
                        pageSize={PAGE_SIZE}
                        total={residenceTotal}
                        loading={residenceLoading}
                        onPage={setResidencePage}
                        label="Residence pagination"
                      />
                    ) : null}
                  </>
                )}
              </>
            )}
          </Panel>
        )}
      </div>
    );
  }

  const count = (status: StaffComplaintStatus) =>
    statCounts === null ? <Skeleton width={28} height={24} /> : statCounts[status] ?? 0;

  const list = (
    <>
      <div className="ws-list-head">
        <span>
          {complaintLoading
            ? 'Loading…'
            : complaintTotal === null
            ? `${complaints.length} complaint(s) loaded`
            : `${complaintTotal} complaint(s) found`}
        </span>
      </div>
      {complaintLoading ? (
        <div className="ws-list-body" aria-label="Loading complaints">
          <Skeleton height={22} />
          <Skeleton height={22} />
          <Skeleton height={22} />
        </div>
      ) : complaintError ? (
        <div className="ws-list-body">
          <Alert tone="error" title="Couldn't load complaints">
            {complaintError}
            <div className="mt-4">
              <Button size="sm" variant="secondary" onClick={() => void loadComplaints()}>
                Try again
              </Button>
            </div>
          </Alert>
        </div>
      ) : complaints.length === 0 ? (
        <div className="ws-list-body">
          <EmptyState icon="search" title={filtersActive ? 'No matching complaints' : 'No complaints yet'}>
            {filtersActive ? 'No complaints found for this filter.' : 'New complaints for your department will appear here.'}
          </EmptyState>
        </div>
      ) : (
        <table className="ws-table" aria-label="Department complaints">
          <thead>
            <tr>
              <th scope="col">Complaint</th>
              <th scope="col">Status</th>
              <th scope="col">Submitted</th>
            </tr>
          </thead>
          <tbody>
            {complaints.map((complaint) => (
              <tr key={complaint.id} className={selectedComplaintId === complaint.id ? 'is-selected' : undefined}>
                <td>
                  <button type="button" className="ws-row-btn" onClick={() => void openComplaint(complaint.id)}>
                    <span className="ws-ref">#{complaint.id}</span> — {complaint.title}
                    <span className="ws-row-sub">{complaint.description_preview}</span>
                    {isHostelStaff && (
                      <span className="ws-row-sub">
                        <strong>Location:</strong> {queueLocation(complaint)}
                      </span>
                    )}
                  </button>
                </td>
                <td data-label="Status">
                  <StatusBadge status={complaint.status} />
                  {complaint.escalated_at && <span className="hmc-tag hmc-tag--escalated">Escalated by HMC</span>}
                </td>
                <td data-label="Submitted" className="ws-nowrap ws-muted">
                  {formatDate(complaint.created_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {complaintTotal !== null ? (
        <Pagination
          page={complaintPage}
          pageSize={PAGE_SIZE}
          total={complaintTotal}
          loading={complaintLoading}
          onPage={setComplaintPage}
          label="Complaint pagination"
        />
      ) : null}
    </>
  );

  const detail =
    selectedComplaintId === null ? (
      <p className="ws-empty-detail">Select a complaint to see its details, history and actions.</p>
    ) : complaintDetailLoading ? (
      <div aria-label="Loading complaint details">
        <Skeleton height={24} />
        <Skeleton height={24} />
        <Skeleton height={24} />
      </div>
    ) : complaintDetailError ? (
      <Alert tone="error" title="Couldn't load complaint">
        {complaintDetailError}
        <div className="mt-4">
          <Button size="sm" variant="secondary" onClick={() => void openComplaint(selectedComplaintId)}>
            Try again
          </Button>
        </div>
      </Alert>
    ) : complaintDetail ? (
      <div className="staff-detail">
        <h3 className="ws-detail__title">
          #{complaintDetail.id} — {complaintDetail.title}
        </h3>
        <div className="ws-detail__badges">
          <StatusBadge status={complaintDetail.status} />
        </div>
        {complaintDetail.escalated_at && (
          <Alert tone="info" title={`Escalated by HMC${complaintDetail.hmc_group_label ? ` (${complaintDetail.hmc_group_label})` : ''}`}>
            {complaintDetail.escalation_reason ?? 'The HMC member could not resolve this complaint.'}
          </Alert>
        )}
        {complaintDetail.status === 'reopened' && (
          <Alert tone="info" title="Reopened complaint">
            The student reopened this complaint. Review it before taking action.
          </Alert>
        )}
        <p className="ws-detail__desc">{complaintDetail.description}</p>
        <dl className="ws-facts">
          <dt>Department</dt>
          <dd>{complaintDetail.department_name}</dd>
          {complaintDetail.hostel || complaintDetail.wing || complaintDetail.floor ? (
            <>
              <dt>Location</dt>
              <dd>{[complaintDetail.hostel, complaintDetail.wing, complaintDetail.floor].filter(Boolean).join(', ')}</dd>
            </>
          ) : null}
          <dt>Submitted</dt>
          <dd>{readableDate(complaintDetail.created_at)}</dd>
          <dt>Last updated</dt>
          <dd>{readableDate(complaintDetail.updated_at)}</dd>
        </dl>

        <section className="ws-detail__section">
          <h3>Update complaint status</h3>
          {complaintDetail.status === 'resolved' ? (
            <p className="muted-note">
              This complaint is resolved. The student can reopen it within 7 days.
            </p>
          ) : complaintDetail.status === 'rejected' ? (
            <Alert tone="error" title="Complaint rejected">
              This complaint has been rejected. Rejected complaints cannot be reopened or updated further.
            </Alert>
          ) : (
            <form
              className="ws-form"
              onSubmit={(event) => {
                event.preventDefault();
                void submitComplaintStatus();
              }}
            >
              <label htmlFor="next-status">New status</label>
              <select
                id="next-status"
                value={nextStatus}
                onChange={(event) =>
                  setNextStatus(event.target.value as 'in_progress' | 'resolved' | 'rejected')
                }
              >
                {complaintDetail.status === 'in_progress' ? (
                  <option value="resolved">Resolved</option>
                ) : (
                  <option value="in_progress">In progress</option>
                )}
                <option value="rejected">Rejected</option>
              </select>
              <label htmlFor="complaint-remark">
                {nextStatus === 'rejected' ? 'Reason for rejection (required)' : 'Remark (required)'}
              </label>
              <textarea
                id="complaint-remark"
                value={complaintRemark}
                onChange={(event) => setComplaintRemark(event.target.value)}
                maxLength={2000}
                required
                rows={3}
                placeholder={
                  nextStatus === 'rejected'
                    ? 'Explain why this complaint is being rejected...'
                    : 'What was done, or what happens next'
                }
              />
              <p className="muted-note">{complaintRemark.trim().length}/2000 characters</p>
              {complaintActionError && <Alert tone="error">{complaintActionError}</Alert>}
              {complaintActionMessage && <Alert tone="info">{complaintActionMessage}</Alert>}
              <div>
                <Button
                  type="submit"
                  disabled={complaintSaving || !complaintRemark.trim()}
                  loading={complaintSaving}
                >
                  {nextStatus === 'rejected' ? 'Reject complaint' : 'Save status update'}
                </Button>
              </div>
            </form>
          )}
        </section>

        <section className="ws-detail__section">
          <h3>Status history</h3>
          {historyError ? (
            <p role="alert" className="muted-note">
              Couldn't load status history: {historyError}
            </p>
          ) : history.length === 0 ? (
            <p className="muted-note">No status history is available.</p>
          ) : (
            <ol className="ws-timeline">
              {history.map((event) => (
                <li key={event.id}>
                  <strong>{readableStatus(event.to_status)}</strong>
                  <small>{readableDate(event.created_at)}</small>
                  {event.remark && (
                    <p>
                      <strong>
                        {event.to_status === 'rejected' ? 'Reason for rejection: ' : 'Remark: '}
                      </strong>
                      {event.remark}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="ws-detail__section">
          {/* Sprint 5 S5-06: keyed so switching complaints starts a fresh thread. */}
          <ComplaintComments
            key={complaintDetail.id}
            complaintId={complaintDetail.id}
            audience="staff"
            headingLevel={3}
          />
        </section>
      </div>
    ) : null;

  return (
    <div className="ws-page">
      {header}
      {scopeAlert}
      {hasNoHostels ? (
        noHostels
      ) : (
        <>
          <StatRow
            label="Complaints by status"
            stats={[
              { label: 'Submitted', value: count('submitted'), tone: 'submitted' },
              { label: 'In progress', value: count('in_progress'), tone: 'in_progress' },
              { label: 'Reopened', value: count('reopened'), tone: 'reopened' },
              { label: 'Resolved', value: count('resolved'), tone: 'resolved' },
            ]}
          />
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
                  setComplaintPage(0);
                }}
              />
            }
          >
            <FilterField label="Status" htmlFor="complaint-filter">
              <select
                id="complaint-filter"
                aria-label="Filter by status"
                value={complaintFilter}
                onChange={(event) => {
                  setComplaintFilter(event.target.value as ComplaintFilter);
                  setComplaintPage(0);
                }}
              >
                {complaintFilters.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </FilterField>
            {isHostelStaff && hostels.length > 0 && (
              <FilterField label="Hostel" htmlFor="hostel-filter">
                <select
                  id="hostel-filter"
                  aria-label="Filter by hostel"
                  value={hostelFilter ?? ''}
                  onChange={(event) => {
                    setHostelFilter(event.target.value ? Number(event.target.value) : null);
                    setComplaintPage(0);
                  }}
                >
                  <option value="">All my hostels</option>
                  {hostels.map((hostel) => (
                    <option key={hostel.id} value={hostel.id}>
                      {hostel.name}
                    </option>
                  ))}
                </select>
              </FilterField>
            )}
            <FilterField label="From" htmlFor="complaint-date-from">
              <input
                id="complaint-date-from"
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(event) => {
                  setDateFrom(event.target.value);
                  setComplaintPage(0);
                }}
              />
            </FilterField>
            <FilterField label="To" htmlFor="complaint-date-to">
              <input
                id="complaint-date-to"
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(event) => {
                  setDateTo(event.target.value);
                  setComplaintPage(0);
                }}
              />
            </FilterField>
            <FilterField label="Sort" htmlFor="complaint-sort">
              <select
                id="complaint-sort"
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as SortOrder);
                  setComplaintPage(0);
                }}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="updated">Recently updated</option>
              </select>
            </FilterField>
          </FilterBar>
          <Workspace list={list} detail={detail} />
        </>
      )}
    </div>
  );
}
