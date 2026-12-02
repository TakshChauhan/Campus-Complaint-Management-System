import React, { ReactNode, useCallback, useEffect, useState } from 'react';
import { getHealthApi, getReadinessApi } from '../api/system';
import { getDepartmentsApi } from '../api/departments';
import { getAdminMetricsSummaryApi } from '../api/admin';
import { errorMessage } from '../api/client';
import { AdminMetricsSummary, Department, HealthResponse, ReadinessResponse } from '../types';
import { Alert, Button, DetailList, PageHeader, Panel, Skeleton, StatusBadge } from '../components/ui';
import { CoverageGapsSection } from '../components/CoverageGapsSection';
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

  const load = useCallback((signal?: AbortSignal) => {
    setHealth({ state: 'loading' });
    setReady({ state: 'loading' });
    setDepartments({ state: 'loading' });
    setMetrics({ state: 'loading' });

    const settle = <T,>(p: Promise<T>, set: (v: Load<T>) => void) =>
      p
        .then((data) => set({ state: 'ok', data, checkedAt: new Date() }))
        .catch((err) => {
          if (!signal?.aborted) set({ state: 'error', message: errorMessage(err) });
        });

    settle(getHealthApi(signal), setHealth);
    settle(getReadinessApi(signal), setReady);
    settle(getDepartmentsApi(signal), setDepartments);
    settle(getAdminMetricsSummaryApi(signal), setMetrics);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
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
        title="Admin metrics & system overview"
        actions={
          <Button size="sm" variant="secondary" icon="refresh" onClick={() => load()}>
            Check again
          </Button>
        }
      />

      {metrics.state === 'error' ? <Alert tone="error">Could not load complaint metrics: {metrics.message}</Alert> : null}

      <StatRow
        label="Complaint statistics by status"
        stats={[
          { label: 'Total complaints', value: totalComplaintsCount(), testId: 'stat-total' },
          { label: 'Submitted', value: countFor('submitted'), tone: 'submitted', testId: 'stat-submitted' },
          { label: 'In progress', value: countFor('in_progress'), tone: 'in_progress', testId: 'stat-in-progress' },
          { label: 'Reopened', value: countFor('reopened'), tone: 'reopened', testId: 'stat-reopened' },
          { label: 'Resolved', value: countFor('resolved'), tone: 'resolved', testId: 'stat-resolved' },
        ]}
      />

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
          <div className="metric-definition-box" role="region" aria-label="Metric definition">
            <p className="metric-definition-box__text">
              Average = mean of (resolved_at − created_at), in hours, over complaints resolved in the last 30 days. A
              reopened complaint counts from its first submission to its final resolution.
            </p>
          </div>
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

        {/* Student ratings (PR #116) are added here after #116 is merged; see docs/integration/PENDING_TEAM_PRS.md. */}

        <Panel title="Service status">
          <DetailList
            items={[
              { label: 'API', value: apiValue },
              { label: 'Database', value: dbValue },
              { label: 'Version', value: health.state === 'ok' ? health.data.version : '—' },
              { label: 'Environment', value: health.state === 'ok' ? health.data.environment : '—' },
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
        </Panel>
      </div>

      <CoverageGapsSection />
    </div>
  );
}
