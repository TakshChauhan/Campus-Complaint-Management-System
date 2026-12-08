import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { getHealthApi, getReadinessApi } from '../api/system';
import { getDepartmentsApi } from '../api/departments';
import { getAdminMetricsSummaryApi, getFeedbackMetricsApi } from '../api/admin';
import { errorMessage } from '../api/client';
import { AdminMetricsSummary, Department, FeedbackMetricsResponse, HealthResponse, ReadinessResponse } from '../types';
import { Alert, Button, DetailList, PageHeader, Panel, Skeleton, StatusBadge } from '../components/ui';
import { CoverageGapsSection } from '../components/CoverageGapsSection';
import { ComplaintHeatmap } from '../components/ComplaintHeatmap';
import { useDocumentTitle } from '../hooks/useMediaState';
import { StatRow } from '../components/workspace';

type Load<T> = { state: 'loading' } | { state: 'ok'; data: T; checkedAt: Date } | { state: 'error'; message: string };

function Indicator({ tone, children }: { tone: 'ok' | 'bad' | 'unknown'; children: ReactNode }) {
  return (
    <span className={`indicator indicator--${tone}`}>
      <span className="indicator__dot" aria-hidden="true" />
      {children}
    </span>
  );
}

export default function AdminDashboard() {
  useDocumentTitle('Admin overview');
  const [health, setHealth] = useState<Load<HealthResponse>>({ state: 'loading' });
  const [ready, setReady] = useState<Load<ReadinessResponse>>({ state: 'loading' });
  const [departments, setDepartments] = useState<Load<Department[]>>({ state: 'loading' });
  const [metrics, setMetrics] = useState<Load<AdminMetricsSummary>>({ state: 'loading' });
  const [feedback, setFeedback] = useState<Load<FeedbackMetricsResponse>>({ state: 'loading' });

  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const activeLoad = useRef<AbortController | null>(null);
  const load = useCallback(() => {
    activeLoad.current?.abort();
    const controller = new AbortController();
    activeLoad.current = controller;
    const signal = controller.signal;
    setHealth({ state: 'loading' });
    setReady({ state: 'loading' });
    setDepartments({ state: 'loading' });
    setMetrics({ state: 'loading' });
    setFeedback({ state: 'loading' });

    const settle = <T,>(p: Promise<T>, set: (v: Load<T>) => void) =>
      p
        .then((data) => { if (!signal.aborted) set({ state: 'ok', data, checkedAt: new Date() }); })
        .catch((err) => {
          if (!signal?.aborted) set({ state: 'error', message: errorMessage(err) });
        });

    settle(getHealthApi(signal), setHealth);
    settle(getReadinessApi(signal), setReady);
    settle(getDepartmentsApi(signal), setDepartments);
    settle(getAdminMetricsSummaryApi(signal), setMetrics);
    settle(getFeedbackMetricsApi(signal), setFeedback);
  }, []);

  useEffect(() => {
    load();
    return () => activeLoad.current?.abort();
  }, [load]);

  const apiValue =
    health.state === 'loading' ? (
      <Skeleton width={120} />
    ) : health.state === 'error' ? (
      <Indicator tone="bad">Unreachable</Indicator>
    ) : health.data.status === 'healthy' ? (
      <Indicator tone="ok">Healthy</Indicator>
    ) : (
      <Indicator tone="bad">Degraded</Indicator>
    );

  const dbValue =
    ready.state === 'loading' ? (
      <Skeleton width={120} />
    ) : ready.state === 'error' ? (
      <Indicator tone="unknown">Unknown (API unreachable)</Indicator>
    ) : ready.data.ready ? (
      <Indicator tone="ok">Ready</Indicator>
    ) : (
      <Indicator tone="bad">Not reachable</Indicator>
    );

  const checkedAt = health.state === 'ok' ? health.checkedAt : null;

  // Extract status counts
  const statusCountsMap: Record<string, number> = {};
  if (metrics.state === 'ok') {
    for (const item of metrics.data.status_counts) {
      statusCountsMap[item.status.toLowerCase()] = item.count;
    }
  }

  const countFor = (statusKey: string) => {
    if (metrics.state === 'loading') return <Skeleton width={40} height={28} />;
    if (metrics.state === 'error') return '—';
    return statusCountsMap[statusKey] ?? 0;
  };

  const totalComplaintsCount = () => {
    if (metrics.state === 'loading') return <Skeleton width={50} height={28} />;
    if (metrics.state === 'error') return '—';
    return metrics.data.total_complaints;
  };

  // Resolution metrics
  const resolutionData = metrics.state === 'ok' ? metrics.data.resolution_metrics : null;

  const averageHoursDisplay = () => {
    if (metrics.state === 'loading') return <Skeleton width={140} height={42} />;
    if (!resolutionData || resolutionData.average_resolution_hours === null) return '—';
    return `${resolutionData.average_resolution_hours.toFixed(1)} hrs`;
  };

  const averageDaysSubtext = () => {
    if (!resolutionData || resolutionData.average_resolution_days === null) return null;
    return `(~${resolutionData.average_resolution_days.toFixed(1)} days)`;
  };

  const hrs = (v: number | null | undefined) => (v !== null && v !== undefined ? `${v.toFixed(1)} hrs` : '—');

  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Administration"
        title="Admin metrics & system overview"
        actions={
          <Button size="sm" variant="secondary" icon="refresh" onClick={() => load()}>
            Check again
          </Button>
        }
      />

      {metrics.state === 'error' ? <Alert tone="error" action={<Button size="sm" variant="secondary" onClick={load}>Retry metrics</Button>}>Could not load complaint metrics: {metrics.message}</Alert> : null}

      <StatRow
        label="Complaint statistics by status"
        stats={[
          { label: 'Total complaints', value: totalComplaintsCount(), testId: 'stat-total' },
          { label: 'Submitted', value: countFor('submitted'), tone: 'submitted', testId: 'stat-submitted' },
          { label: 'In progress', value: countFor('in_progress'), tone: 'in_progress', testId: 'stat-in-progress' },
          { label: 'Reopened', value: countFor('reopened'), tone: 'reopened', testId: 'stat-reopened' },
          { label: 'Resolved', value: countFor('resolved'), tone: 'resolved', testId: 'stat-resolved' },
          { label: 'Rejected', value: countFor('rejected'), tone: 'rejected', testId: 'stat-rejected' },
        ]}
      />

      <ComplaintHeatmap />

      <div className="admin-overview-grid">
        <Panel title="Resolution time (last 30 days)">
          <div className="metric-highlight">
            <span className="metric-highlight__val">{averageHoursDisplay()}</span>
            <span className="metric-highlight__unit">{averageDaysSubtext()}</span>
          </div>
          {metrics.state === 'loading' ? (
            <div className="row-skeletons">
              <Skeleton height={18} width="80%" />
              <Skeleton height={18} width="60%" />
            </div>
          ) : (
            <DetailList
              items={[
                { label: 'Rolling window', value: `${resolutionData?.window_days ?? 30} days` },
                { label: 'Resolved in window', value: `${resolutionData?.resolved_count ?? 0} complaints` },
                { label: 'Median', value: hrs(resolutionData?.median_resolution_hours) },
                { label: 'Fastest', value: hrs(resolutionData?.min_resolution_hours) },
                { label: 'Longest', value: hrs(resolutionData?.max_resolution_hours) },
              ]}
            />
          )}
        </Panel>

        <Panel title="Complaints by department">
          {departments.state === 'loading' || metrics.state === 'loading' ? (
            <div className="row-skeletons">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} height={18} width={`${60 + ((i * 13) % 30)}%`} />
              ))}
            </div>
          ) : departments.state === 'error' ? (
            <Alert tone="error">Departments couldn't be loaded: {departments.message}</Alert>
          ) : departments.data.length === 0 ? (
            <p className="muted-note">No active departments available.</p>
          ) : (
            <table className="ws-table ws-table--compact" aria-label="Department-wise complaint counts">
              <thead>
                <tr>
                  <th scope="col">Department</th>
                  <th scope="col" style={{ textAlign: 'right' }}>
                    Complaints
                  </th>
                </tr>
              </thead>
              <tbody>
                {departments.data.map((d) => {
                  const deptCount =
                    metrics.state === 'ok'
                      ? metrics.data.department_counts.find((dc) => dc.department_id === d.id)?.count ?? 0
                      : '—';
                  return (
                    <tr key={d.id}>
                      <th scope="row">{d.name}</th>
                      <td style={{ textAlign: 'right' }}>
                        <span className="dept-count-badge">{deptCount}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>

        <section className="admin-feedback-summary" aria-label="Feedback rating summary">
          <Panel title="Feedback Rating Summary">
            {feedback.state === 'loading' ? (
              <div className="row-skeletons" aria-label="Loading feedback metrics">
                <Skeleton height={28} width="35%" />
                <Skeleton height={18} width="70%" />
                <Skeleton height={18} width="55%" />
              </div>
            ) : feedback.state === 'error' ? (
              <Alert tone="error" action={<Button size="sm" variant="secondary" onClick={load}>Retry feedback metrics</Button>}>
                Could not load feedback metrics: {feedback.message}
              </Alert>
            ) : feedback.data.count === 0 ? (
              <p className="muted-note">No feedback ratings have been submitted yet.</p>
            ) : (
              <div className="space-y-4">
                <div className="metric-highlight">
                  <span className="metric-highlight__val">
                    {feedback.data.average_rating?.toFixed(2) ?? '—'} / 5
                  </span>
                  <span className="metric-highlight__unit">Average rating</span>
                  <span className="text-sm">Based on {feedback.data.count} responses</span>
                </div>
                <div>
                  <h3 className="font-medium mb-2">Rating distribution</h3>
                  <div className="space-y-2">
                    {[5, 4, 3, 2, 1].map((rating) => (
                      <div key={rating} className="flex items-center gap-3">
                        <span className="w-20">{rating} stars</span>
                        <span className="font-medium">
                          {feedback.data.distribution[rating] ?? 0} responses
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                {feedback.data.by_department.length > 0 ? (
                  <div>
                    <h3 className="font-medium mb-2">Department-wise ratings</h3>
                    <table className="dept-table" aria-label="Department-wise feedback ratings">
                      <thead>
                        <tr>
                          <th scope="col">Department</th>
                          <th scope="col" style={{ textAlign: 'right' }}>Responses</th>
                          <th scope="col" style={{ textAlign: 'right' }}>Average rating</th>
                        </tr>
                      </thead>
                      <tbody>
                        {feedback.data.by_department.map((department) => (
                          <tr key={department.department_id}>
                            <th scope="row">{department.department_name}</th>
                            <td style={{ textAlign: 'right' }}>{department.count}</td>
                            <td style={{ textAlign: 'right' }}>
                              {department.average_rating?.toFixed(2) ?? '—'} / 5
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            )}
          </Panel>
        </section>

      </div>

      <CoverageGapsSection />

      <Panel title="Service status" className="admin-service-status">
        <DetailList
          items={[
            { label: 'API', value: apiValue },
            { label: 'Database', value: dbValue },
            {
              label: 'Last checked',
              value: checkedAt
                ? checkedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })
                : '—',
            },
          ]}
        />
        {health.state === 'error' ? (
          <Alert tone="error" className="mt-4">
            The health endpoint did not respond: {health.message}
          </Alert>
        ) : null}
        <div className="admin-service-status__technical">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showTechnicalDetails}
            aria-controls="admin-service-technical-details"
            onClick={() => setShowTechnicalDetails((visible) => !visible)}
          >
            {showTechnicalDetails ? 'Hide technical details' : 'Technical details'}
          </Button>
          <div id="admin-service-technical-details" hidden={!showTechnicalDetails}>
            {showTechnicalDetails ? (
              <DetailList
                items={[
                  { label: 'Version', value: health.state === 'ok' ? health.data.version : '—' },
                  { label: 'Environment', value: health.state === 'ok' ? health.data.environment : '—' },
                  {
                    label: 'Deployed commit',
                    value: health.state === 'ok' && health.data.commit
                      ? <code className="admin-service-status__commit">{health.data.commit}</code>
                      : health.state === 'ok' ? 'Unknown' : '—',
                  },
                ]}
              />
            ) : null}
          </div>
        </div>
      </Panel>
    </div>
  );
}
