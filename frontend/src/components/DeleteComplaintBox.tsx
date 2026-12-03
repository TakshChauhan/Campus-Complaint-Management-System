import { useEffect, useState } from 'react';
import { deleteComplaintApi } from '../api/complaints';
import { errorMessage } from '../api/client';
import { useNavigate } from '../lib/router';
import { Alert, Button, Icon } from './ui';

const timeFormatter = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });

/**
 * Lets a student delete their own complaint while the backend still allows it
 * (status 'submitted' and within 1 hour of submitting). The backend sends the
 * deadline; this box hides itself once it passes. The backend re-checks on delete.
 */
export function DeleteComplaintBox({ complaintId, deadline }: { complaintId: number; deadline: string }) {
  const navigate = useNavigate();
  const deadlineMs = Date.parse(deadline);
  const [now, setNow] = useState(() => Date.now());
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  if (!Number.isFinite(deadlineMs) || now >= deadlineMs) return null;

  const minutesLeft = Math.max(1, Math.ceil((deadlineMs - now) / 60_000));

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteComplaintApi(complaintId);
      navigate('/complaints', { replace: true });
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete this complaint."));
      setDeleting(false);
    }
  };

  return (
    <div className="delete-box" role="region" aria-label="Delete complaint">
      <div className="delete-box__head">
        <span className="delete-box__icon" aria-hidden="true">
          <Icon name="alert" size={20} />
        </span>
        <div>
          <h3 className="delete-box__title">Raised this by mistake?</h3>
          <p className="delete-box__text">
            You can delete it until {timeFormatter.format(new Date(deadlineMs))} ({minutesLeft} min left), as long as
            staff haven't started on it.
          </p>
        </div>
      </div>

      {error ? (
        <Alert tone="error" title="Couldn't delete">
          {error}
        </Alert>
      ) : null}

      {!confirming ? (
        <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
          Delete complaint
        </Button>
      ) : (
        <div className="delete-box__actions">
          <span className="delete-box__confirm">This can't be undone.</span>
          <Button variant="danger" size="sm" loading={deleting} onClick={handleDelete}>
            {deleting ? 'Deleting…' : 'Yes, delete'}
          </Button>
          <Button variant="ghost" size="sm" disabled={deleting} onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
