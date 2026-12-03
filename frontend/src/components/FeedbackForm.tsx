import React, { useEffect, useId, useRef, useState } from 'react';
import {
  FEEDBACK_COMMENT_MAX_LENGTH,
  countUnicodeCharacters,
  getComplaintFeedbackApi,
  submitComplaintFeedbackApi,
} from '../api/feedback';
import { ApiClientError, errorMessage } from '../api/client';
import { ComplaintFeedback } from '../types';
import { Alert, Button, Icon, Skeleton } from './ui';

export interface FeedbackFormProps {
  complaintId: number;
  initialFeedback?: ComplaintFeedback | null;
  onFeedbackSubmitted?: (feedback: ComplaintFeedback) => void;
  onRefetch?: () => void;
}

export function FeedbackForm({
  complaintId,
  initialFeedback = null,
  onFeedbackSubmitted,
  onRefetch,
}: FeedbackFormProps) {
  const commentId = useId();
  const [feedback, setFeedback] = useState<ComplaintFeedback | null>(initialFeedback);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retryingLookup, setRetryingLookup] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [refetchError, setRefetchError] = useState<string | null>(null);

  const activeComplaintIdRef = useRef(complaintId);
  activeComplaintIdRef.current = complaintId;
  const requestGenRef = useRef(0);

  useEffect(() => {
    requestGenRef.current += 1;
    setFeedback(
      initialFeedback && initialFeedback.complaint_id === complaintId ? initialFeedback : null
    );
    setRating(null);
    setComment('');
    setSubmitting(false);
    setRetryingLookup(false);
    setValidationError(null);
    setSubmitError(null);
    setRefetchError(null);
  }, [complaintId, initialFeedback]);

  // Never show feedback belonging to a different complaint ID while props transition
  const currentFeedback =
    feedback && feedback.complaint_id === complaintId
      ? feedback
      : initialFeedback && initialFeedback.complaint_id === complaintId
        ? initialFeedback
        : null;

  const commentCharCount = countUnicodeCharacters(comment);
  const trimmedComment = comment.trim();
  const isCommentOverLimit = commentCharCount > FEEDBACK_COMMENT_MAX_LENGTH;
  const commentError = isCommentOverLimit
    ? `Comment must be ${FEEDBACK_COMMENT_MAX_LENGTH} characters or fewer (${commentCharCount}/${FEEDBACK_COMMENT_MAX_LENGTH}).`
    : null;

  const performConflictLookup = async (targetComplaintId: number, generation: number) => {
    setRetryingLookup(true);
    setRefetchError(null);
    setSubmitError(null);

    try {
      const existing = await getComplaintFeedbackApi(targetComplaintId);
      if (
        activeComplaintIdRef.current !== targetComplaintId ||
        requestGenRef.current !== generation
      ) {
        return;
      }
      if (existing) {
        setFeedback(existing);
        onFeedbackSubmitted?.(existing);
      } else {
        setSubmitError('Feedback could not be submitted because this complaint is no longer resolved.');
        onRefetch?.();
      }
    } catch (lookupErr) {
      if (
        activeComplaintIdRef.current !== targetComplaintId ||
        requestGenRef.current !== generation
      ) {
        return;
      }
      setRefetchError(
        errorMessage(
          lookupErr,
          'Could not verify existing feedback after conflict. Please retry.'
        )
      );
    } finally {
      if (
        activeComplaintIdRef.current === targetComplaintId &&
        requestGenRef.current === generation
      ) {
        setRetryingLookup(false);
      }
    }
  };

  if (currentFeedback) {
    return (
      <div className="feedback-box feedback-box--submitted" role="region" aria-label="Resolution feedback">
        <div className="feedback-box__head">
          <span className="feedback-box__icon" aria-hidden="true">
            <Icon name="check" size={20} />
          </span>
          <div>
            <h3 className="feedback-box__title">Feedback recorded</h3>
            <p className="feedback-box__text">Thank you for rating how this complaint was handled.</p>
          </div>
        </div>
        <div className="feedback-display">
          <p className="feedback-rating-statement" data-testid="feedback-rating-statement">
            You rated this {currentFeedback.rating}/5
          </p>
          {currentFeedback.comment ? (
            <p className="feedback-comment-quote" data-testid="feedback-comment-quote">
              "{currentFeedback.comment}"
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  if (retryingLookup) {
    return (
      <div className="feedback-box" role="region" aria-label="Checking resolution feedback" aria-busy="true">
        <Skeleton width="45%" height={18} />
        <Skeleton width="75%" height={14} />
      </div>
    );
  }

  if (refetchError) {
    return (
      <div className="feedback-box" role="region" aria-label="Resolution feedback error">
        <Alert
          tone="error"
          title="Couldn't load feedback"
          action={
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onClick={() => void performConflictLookup(complaintId, requestGenRef.current)}
            >
              Retry
            </Button>
          }
        >
          {refetchError}
        </Alert>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || retryingLookup) return;

    if (rating === null) {
      setValidationError('Please select a rating between 1 and 5.');
      return;
    }

    if (isCommentOverLimit) {
      return;
    }

    const targetComplaintId = complaintId;
    const generation = requestGenRef.current;

    setSubmitting(true);
    setValidationError(null);
    setSubmitError(null);

    try {
      const result = await submitComplaintFeedbackApi(targetComplaintId, {
        rating,
        comment: trimmedComment || undefined,
      });
      if (
        activeComplaintIdRef.current !== targetComplaintId ||
        requestGenRef.current !== generation
      ) {
        return;
      }
      setFeedback(result);
      onFeedbackSubmitted?.(result);
    } catch (err) {
      if (
        activeComplaintIdRef.current !== targetComplaintId ||
        requestGenRef.current !== generation
      ) {
        return;
      }
      if (err instanceof ApiClientError && err.status === 409) {
        setSubmitting(false);
        await performConflictLookup(targetComplaintId, generation);
        return;
      }
      setSubmitError(errorMessage(err, 'Failed to submit feedback.'));
    } finally {
      if (
        activeComplaintIdRef.current === targetComplaintId &&
        requestGenRef.current === generation
      ) {
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="feedback-box" role="region" aria-label="Resolution feedback">
      <div className="feedback-box__head">
        <span className="feedback-box__icon" aria-hidden="true">
          <Icon name="info" size={20} />
        </span>
        <div>
          <h3 className="feedback-box__title">How was your complaint resolved?</h3>
          <p className="feedback-box__text">
            Please rate how this issue was handled to help us improve campus services.
          </p>
        </div>
      </div>

      {submitError ? (
        <Alert tone="error" title="Couldn't submit feedback" className="mb-4">
          {submitError}
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit} className="feedback-form" noValidate>
        <fieldset className="feedback-rating-group" aria-required="true">
          <legend className="field__label">
            Rating <span className="field__required" aria-hidden="true">*</span>
          </legend>
          <div className="feedback-rating-options" role="radiogroup" aria-label="Resolution rating (1 to 5)">
            {[1, 2, 3, 4, 5].map((val) => (
              <label
                key={val}
                htmlFor={`rating-${complaintId}-${val}`}
                className={`rating-option ${rating === val ? 'rating-option--selected' : ''}`}
              >
                <input
                  type="radio"
                  id={`rating-${complaintId}-${val}`}
                  name={`rating-${complaintId}`}
                  value={val}
                  checked={rating === val}
                  onChange={() => {
                    setRating(val);
                    setValidationError(null);
                  }}
                  disabled={submitting}
                  aria-label={`${val} star${val > 1 ? 's' : ''}`}
                />
                <span aria-hidden="true">{val}</span>
              </label>
            ))}
          </div>
          {validationError ? (
            <p className="field__error" id={`rating-error-${complaintId}`}>
              <Icon name="alert" size={16} />
              {validationError}
            </p>
          ) : null}
        </fieldset>

        <div className={['field', commentError && 'field--invalid'].filter(Boolean).join(' ')}>
          <div className="field__labelrow">
            <label htmlFor={commentId} className="field__label">
              Comments <span className="field__optional">(optional)</span>
            </label>
            <span
              className={['field__counter', commentCharCount > FEEDBACK_COMMENT_MAX_LENGTH && 'field__counter--over']
                .filter(Boolean)
                .join(' ')}
              aria-live="polite"
            >
              {commentCharCount}/{FEEDBACK_COMMENT_MAX_LENGTH}
            </span>
          </div>
          <textarea
            id={commentId}
            name="comment"
            className="input input--textarea"
            placeholder="Optional comment about the resolution process..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            disabled={submitting}
            aria-invalid={commentError ? true : undefined}
            aria-describedby={commentError ? `${commentId}-error` : `${commentId}-hint`}
          />
          {commentError ? (
            <p className="field__error" id={`${commentId}-error`}>
              <Icon name="alert" size={16} />
              {commentError}
            </p>
          ) : (
            <p className="field__hint" id={`${commentId}-hint`}>
              Optional feedback up to 500 characters.
            </p>
          )}
        </div>

        <div className="feedback-form__actions">
          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            disabled={submitting || isCommentOverLimit}
          >
            Submit feedback
          </Button>
        </div>
      </form>
    </div>
  );
}
