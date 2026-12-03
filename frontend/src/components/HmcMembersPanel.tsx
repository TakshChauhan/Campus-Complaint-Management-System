import { useCallback, useEffect, useMemo, useState } from 'react';

import { errorMessage } from '../api/client';
import {
  getHmcAccountsApi,
  getHmcGroupsApi,
  hmcGroupText,
  linkHmcMemberApi,
  removeHmcMemberApi,
  type HmcAccount,
  type HmcGroupMembers,
} from '../api/hmc';
import { Alert, Button, EmptyState, Panel, Skeleton } from './ui';

/**
 * Link HMC committee accounts to wing-pair groups. Hostel staff see only their own
 * hostels; admins see every hostel (the backend decides the scope).
 */
export function HmcMembersPanel() {
  const [groups, setGroups] = useState<HmcGroupMembers[] | null>(null);
  const [accounts, setAccounts] = useState<HmcAccount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hostelFilter, setHostelFilter] = useState('');
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [g, a] = await Promise.all([getHmcGroupsApi(signal), getHmcAccountsApi(signal)]);
      setGroups(g);
      setAccounts(a.filter((acc) => acc.is_active));
      setError(null);
    } catch (err) {
      if (!signal?.aborted) setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const hostels = useMemo(() => {
    const names = new Map<number, string>();
    (groups ?? []).forEach((g) => names.set(g.group.hostel_id, g.group.hostel_name));
    return [...names.entries()];
  }, [groups]);

  const visible = (groups ?? []).filter((g) => !hostelFilter || String(g.group.hostel_id) === hostelFilter);

  const run = async (key: string, action: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setActionError(null);
    setMessage(null);
    try {
      await action();
      setMessage(done);
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  if (error) {
    return (
      <Alert tone="error" title="Couldn't load HMC groups">
        {error}
      </Alert>
    );
  }
  if (groups === null) {
    return (
      <div aria-label="Loading HMC groups">
        <Skeleton height={22} />
        <Skeleton height={22} />
      </div>
    );
  }
  if (groups.length === 0) {
    return (
      <EmptyState icon="inbox" title="No HMC groups in your hostels">
        HMC groups appear here once your hostels are assigned and the groups have been set up.
      </EmptyState>
    );
  }

  return (
    <Panel title="HMC members by wing pair">
      <p className="muted-note">
        Complaints about a wing pair go to its HMC member first. If no member is linked, they come straight to hostel
        staff. HMC members sign up on the Staff tab with the HMC code and are linked to the wing pair they choose; you can link or remove them here.
      </p>
      {hostels.length > 1 && (
        <label className="ws-field mb-4" htmlFor="hmc-hostel-filter">
          <span className="ws-field__label">Hostel</span>
          <select id="hmc-hostel-filter" value={hostelFilter} onChange={(e) => setHostelFilter(e.target.value)}>
            <option value="">All hostels</option>
            {hostels.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {message && <Alert tone="info">{message}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}
      <table className="ws-table hmc-members-table" aria-label="HMC members">
        <thead>
          <tr>
            <th scope="col">Wing pair</th>
            <th scope="col">HMC members</th>
            <th scope="col">Link an HMC account</th>
          </tr>
        </thead>
        <tbody>
          {visible.map(({ group, members }) => {
            const linkable = accounts.filter((a) => !members.some((m) => m.id === a.id));
            const label = `${group.hostel_name} — ${hmcGroupText(group)}`;
            return (
              <tr key={group.id}>
                <td data-label="Wing pair">{label}</td>
                <td data-label="HMC members">
                  {members.length === 0 ? (
                    <span className="ws-muted">None — complaints go to hostel staff</span>
                  ) : (
                    <ul className="hmc-member-list">
                      {members.map((m) => (
                        <li key={m.id}>
                          <span>
                            {m.name} <span className="ws-muted">({m.email})</span>
                            {!m.is_active && <span className="ws-muted"> · inactive</span>}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove ${m.name} from ${label}`}
                            disabled={busy !== null}
                            loading={busy === `remove-${group.id}-${m.id}`}
                            onClick={() =>
                              void run(`remove-${group.id}-${m.id}`, () => removeHmcMemberApi(group.id, m.id), `${m.name} removed from ${label}.`)
                            }
                          >
                            Remove
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td data-label="Link an HMC account">
                  {linkable.length === 0 ? (
                    <span className="ws-muted">No other HMC accounts</span>
                  ) : (
                    <div className="hmc-link-row">
                      <select
                        aria-label={`HMC account for ${label}`}
                        value={choice[group.id] ?? ''}
                        onChange={(e) => setChoice((prev) => ({ ...prev, [group.id]: e.target.value }))}
                      >
                        <option value="">Choose account…</option>
                        {linkable.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.email})
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!choice[group.id] || busy !== null}
                        loading={busy === `link-${group.id}`}
                        onClick={() =>
                          void run(
                            `link-${group.id}`,
                            () => linkHmcMemberApi(group.id, Number(choice[group.id])),
                            `Linked to ${label}.`,
                          ).then(() => setChoice((prev) => ({ ...prev, [group.id]: '' })))
                        }
                      >
                        Link
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}
