import { useEffect, useRef, useState } from 'react';
import { getMyResidenceApi, updateMyResidenceApi } from '../api/residence';
import { errorMessage } from '../api/client';
import { LocationPicker } from './LocationPicker';
import { Button, Icon } from './ui';

/** "Submit later" hides the popup until the student signs in again (per account, this browser tab session). */
export function residencePromptKey(userId: number): string {
  return `ccms_residence_prompt_later_${userId}`;
}

function laterChosen(userId: number): boolean {
  try {
    return window.sessionStorage.getItem(residencePromptKey(userId)) === '1';
  } catch {
    return false;
  }
}

function rememberLater(userId: number) {
  try {
    window.sessionStorage.setItem(residencePromptKey(userId), '1');
  } catch {
    // Storage blocked: the popup simply shows again next time.
  }
}

/**
 * Popup that asks a student without a declared residence to fill it in right
 * away (instead of finding it in Profile). It can be skipped with "Submit later";
 * the same form stays available in Profile.
 */
export function ResidencePrompt({ userId, onSubmitted }: { userId: number; onSubmitted?: () => void }) {
  const [open, setOpen] = useState(false);
  const [floorId, setFloorId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Show only when the backend confirms there is no residence yet (404 -> null).
  // Any error keeps it closed: the popup must never block the dashboard.
  useEffect(() => {
    if (laterChosen(userId)) return;
    const controller = new AbortController();
    getMyResidenceApi(controller.signal)
      .then((residence) => {
        if (!controller.signal.aborted && residence === null) setOpen(true);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [userId]);

  const later = () => {
    rememberLater(userId);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) later();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
    // later() only depends on userId; re-binding on every render is unnecessary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, saving]);

  if (!open) return null;

  const submit = async () => {
    if (!floorId) {
      setError('Choose your hostel, wing and floor.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateMyResidenceApi(floorId);
      setOpen(false);
      onSubmitted?.();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save your residence. Try again or submit later."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="residence-prompt-title"
        tabIndex={-1}
      >
        <div className="modal__head">
          <span className="modal__icon" aria-hidden="true">
            <Icon name="building" size={22} />
          </span>
          <div>
            <h2 id="residence-prompt-title" className="modal__title">
              Where do you stay on campus?
            </h2>
            <p className="modal__text">
              Add your hostel room so hostel complaints reach the right staff. Hostel staff will verify it.
            </p>
          </div>
        </div>

        <LocationPicker
          idPrefix="residence-prompt"
          value={floorId}
          onChange={(fid) => {
            setFloorId(fid);
            setError(null);
          }}
          required
          error={error}
          disabled={saving}
        />

        <div className="modal__actions">
          <Button variant="ghost" onClick={later} disabled={saving}>
            Submit later
          </Button>
          <Button onClick={submit} loading={saving} disabled={saving}>
            {saving ? 'Submitting…' : 'Submit residence'}
          </Button>
        </div>
        <p className="modal__foot">You can also add or change it any time from Profile.</p>
      </div>
    </div>
  );
}

