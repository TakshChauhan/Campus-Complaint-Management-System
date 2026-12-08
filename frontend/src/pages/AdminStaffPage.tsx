import { useCallback, useEffect, useState } from 'react';
import { getAdminStaffApi, updateStaffHostelsApi } from '../api/admin';
import { getHostelLocationsApi } from '../api/locations';
import { errorMessage } from '../api/client';
import type { AdminStaffListItem, HostelNode } from '../types';
import { HmcMembersPanel } from '../components/HmcMembersPanel';
import { SignupCodesPanel } from '../components/SignupCodesPanel';
import { Alert, Button, PageHeader, Panel, Skeleton } from '../components/ui';
import { useDocumentTitle } from '../hooks/useMediaState';
import '../components/workspace.css';

type Load<T> = { state: 'loading' } | { state: 'ok'; data: T } | { state: 'error'; message: string };

/** Hostel assignment only applies to Hostel-department staff (the API rejects anyone else with 422). */
const isHostelStaff = (member: AdminStaffListItem) => (member.department_name ?? '').trim().toLowerCase() === 'hostel';

export default function AdminStaffPage() {
  useDocumentTitle('Staff & hostels');
  const [staff, setStaff] = useState<Load<AdminStaffListItem[]>>({ state: 'loading' });
  const [hostels, setHostels] = useState<Load<HostelNode[]>>({ state: 'loading' });
  const [savingStaffId, setSavingStaffId] = useState<number | null>(null);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);
  const [assignmentSuccess, setAssignmentSuccess] = useState<string | null>(null);
  const [selectedHostels, setSelectedHostels] = useState<Record<number, number[]>>({});

  const load = useCallback((signal?: AbortSignal) => {
    setStaff({ state: 'loading' });
    setHostels({ state: 'loading' });
    getAdminStaffApi(signal)
      .then((data) => setStaff({ state: 'ok', data }))
      .catch((err) => {
        if (!signal?.aborted) setStaff({ state: 'error', message: errorMessage(err) });
      });
    getHostelLocationsApi(signal)
      .then((data) => setHostels({ state: 'ok', data }))
      .catch((err) => {
        if (!signal?.aborted) setHostels({ state: 'error', message: errorMessage(err) });
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleSaveHostels = async (member: AdminStaffListItem) => {
    setSavingStaffId(member.id);
    setAssignmentError(null);
    setAssignmentSuccess(null);
    const hostelIds = selectedHostels[member.id] ?? member.hostels.map((hostel) => hostel.id);
    try {
      await updateStaffHostelsApi(member.id, { hostel_ids: hostelIds });
    } catch (error) {
      setAssignmentError(errorMessage(error));
      setSavingStaffId(null);
      return;
    }
    setSelectedHostels((previous) => {
      const next = { ...previous };
      delete next[member.id];
      return next;
    });
    setAssignmentSuccess(`Hostel assignments updated for ${member.name}.`);
    try {
      setStaff({ state: 'ok', data: await getAdminStaffApi() });
    } catch {
      setAssignmentError(
        'Assignments were saved, but the staff list could not be refreshed. Reload the page to see the latest assignments.',
      );
    } finally {
      setSavingStaffId(null);
    }
  };

  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Administration"
        title="Staff & hostels"
        actions={
          <Button size="sm" variant="secondary" icon="refresh" onClick={() => load()}>
            Refresh
          </Button>
        }
      />

      <section aria-label="Staff hostel assignments">
        <Panel title="Staff Hostel Assignments">
          {assignmentError ? <Alert tone="error">{assignmentError}</Alert> : null}
          {assignmentSuccess ? (
            <p role="status" className="text-sm">
              {assignmentSuccess}
            </p>
          ) : null}

          {staff.state === 'loading' ? (
            <div className="row-skeletons">
              <Skeleton height={24} width="55%" />
              <Skeleton height={18} width="80%" />
              <Skeleton height={18} width="65%" />
            </div>
          ) : staff.state === 'error' ? (
            <Alert tone="error">Could not load staff members: {staff.message}</Alert>
          ) : staff.data.length === 0 ? (
            <p className="muted-note">No staff members found.</p>
          ) : hostels.state === 'loading' ? (
            <Skeleton height={60} width="100%" />
          ) : hostels.state === 'error' ? (
            <Alert tone="error">Could not load hostel locations: {hostels.message}</Alert>
          ) : hostels.data.length === 0 ? (
            <p className="muted-note">No active hostels are available.</p>
          ) : (
            <div className="staff-assign-list">
              {staff.data.map((member) => {
                const selectedIds = selectedHostels[member.id] ?? member.hostels.map((hostel) => hostel.id);
                const assignable = isHostelStaff(member);
                return (
                  <article key={member.id} className="staff-assign-row" aria-label={`Hostel assignments for ${member.name}`}>
                    <div className="staff-assign-row__who">
                      <h3>{member.name}</h3>
                      <p className="muted-note">{member.email}</p>
                    </div>
                    <div className="staff-assign-row__facts">
                      <p className="muted-note">Department: {member.department_name ?? 'Not assigned'}</p>
                      <p className="muted-note">
                        Currently assigned:{' '}
                        {member.hostels.length > 0 ? member.hostels.map((hostel) => hostel.name).join(', ') : 'No hostels'}
                      </p>
                    </div>
                    {assignable ? (
                      <div className="staff-assign-row__edit">
                        <fieldset>
                          <legend className="visually-hidden">Assign hostels</legend>
                          {hostels.data.map((hostel) => (
                            <label key={hostel.id} className="staff-assign-check">
                              <input
                                type="checkbox"
                                aria-label={`Assign ${hostel.name} to ${member.name}`}
                                checked={selectedIds.includes(hostel.id)}
                                onChange={(event) => {
                                  const checked = event.target.checked;
                                  setSelectedHostels((previous) => {
                                    const current = previous[member.id] ?? member.hostels.map((item) => item.id);
                                    const next = checked ? [...current, hostel.id] : current.filter((id) => id !== hostel.id);
                                    return { ...previous, [member.id]: next };
                                  });
                                }}
                              />
                              <span>{hostel.name}</span>
                            </label>
                          ))}
                        </fieldset>
                        <Button
                          size="sm"
                          onClick={() => handleSaveHostels(member)}
                          disabled={savingStaffId !== null}
                          loading={savingStaffId === member.id}
                        >
                          Save assignments
                        </Button>
                      </div>
                    ) : (
                      <p className="staff-assign-row__edit muted-note">Hostel assignment applies to Hostel staff only.</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </Panel>
      </section>

      <section aria-label="Staff sign-up codes" className="mt-6">
        <SignupCodesPanel />
      </section>

      <section aria-label="HMC members" className="mt-6">
        <HmcMembersPanel />
      </section>
    </div>
  );
}
