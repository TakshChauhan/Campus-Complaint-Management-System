import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  COMMENT_MAX_LENGTH,
  COMMENT_PAGE_SIZE,
  CommentAudience,
  CommentOut,
  countCharacters,
  getCommentsApi,
  postCommentApi,
} from '../api/comments';
import { ApiClientError, errorMessage } from '../api/client';
import { formatDateTime } from '../lib/format';
import { Alert, Button, Skeleton, TextAreaField } from './ui';

type LoadState = 'loading' | 'ready' | 'not_found' | 'error';
type CopyState = 'idle' | 'copied' | 'manual';

interface ComplaintCommentsProps {
  complaintId: number;
  /** Which route family to use: the student's own complaint, or the staff queue. */
  audience: CommentAudience;
  /** Heading level, so the section fits the page it sits in (h2 on the student page, h3 in the staff panel). */
  headingLevel?: 2 | 3;
  className?: string;
}

/**
 * Who wrote a comment, from the viewer's side: "You" for the viewer's own,
 * otherwise "Staff" or "Student". Anything that is not a student counts as staff.
 */
export function commentAuthorLabel(comment: CommentOut): 'You' | 'Staff' | 'Student' {
  if (comment.is_mine) return 'You';
  return comment.author_role === 'student' ? 'Student' : 'Staff';
}

/** Oldest first. The server already sorts this way; sorting again keeps merged pages in order. */
function sortComments(items: CommentOut[]): CommentOut[] {
  return [...items].sort((a, b) => {
    const diff = Date.parse(a.created_at) - Date.parse(b.created_at);
    return Number.isNaN(diff) || diff === 0 ? a.id - b.id : diff;
  });
}

function mergeComments(existing: CommentOut[], incoming: CommentOut[]): CommentOut[] {
  const byId = new Map<number, CommentOut>();
  for (const comment of existing) byId.set(comment.id, comment);
  for (const comment of incoming) byId.set(comment.id, comment);
  return sortComments([...byId.values()]);
}

function isNotFound(err: unknown): boolean {
  return err instanceof ApiClientError && err.status === 404;
}

export function ComplaintComments({ complaintId, audience, headingLevel = 2, className }: ComplaintCommentsProps) {
  const headingId = useId();
  const keptDraftId = useId();
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const otherParty = audience === 'staff' ? 'the student' : 'staff';

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [comments, setComments] = useState<CommentOut[]>([]);
  // The server's X-Total-Count. When it is missing, a full last page means there may be more.
  const [total, setTotal] = useState<number | null>(null);
  const [lastPageFull, setLastPageFull] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const keptDraftRef = useRef<HTMLTextAreaElement>(null);
  const sendingRef = useRef(false);
  const refocusRef = useRef(false);
  // Bumped whenever the thread being shown changes, so a slow reply for the
  // previous complaint can never land in the new one.
  const generationRef = useRef(0);
  // The thread as rendered, readable between awaits. Page fetches continue from its
  // length, which is always a gap-free prefix because pages are only added in order.
  const commentsRef = useRef<CommentOut[]>([]);
  // Page fetches run one at a time, so a Load more click and the catch-up after a post never overlap.
  const pendingFetchRef = useRef<Promise<void> | null>(null);
  // A comment was sent but the thread has not been brought up to date yet; the next load runs to the end.
  const needsTailRef = useRef(false);
  const hasMoreRef = useRef(false);

  const hasMore = total !== null ? comments.length < total : lastPageFull;
  hasMoreRef.current = hasMore;

  useEffect(() => {
    const controller = new AbortController();
    generationRef.current += 1;
    setLoadState('loading');
    setLoadError(null);
    commentsRef.current = [];
    pendingFetchRef.current = null;
    needsTailRef.current = false;
    setComments([]);
    setTotal(null);
    setLastPageFull(false);
    setLoadMoreError(null);
    setLoadingMore(false);
    // A draft written for one complaint must never be posted to another.
    setDraft('');
    setSendError(null);
    setCopyState('idle');
    setSending(false);
    sendingRef.current = false;

    getCommentsApi(complaintId, audience, { offset: 0 }, controller.signal)
      .then((page) => {
        commentsRef.current = sortComments(page.items);
        setComments(commentsRef.current);
        setTotal(page.total);
        setLastPageFull(page.items.length >= COMMENT_PAGE_SIZE);
        setLoadState('ready');
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (isNotFound(err)) {
          setLoadState('not_found');
        } else {
          setLoadError(errorMessage(err, "Couldn't load comments."));
          setLoadState('error');
        }
      });

    return () => controller.abort();
  }, [complaintId, audience, reloadKey]);

  /** Add comments to the thread, de-duplicated by id and in order. */
  const commit = useCallback((incoming: CommentOut[]) => {
    commentsRef.current = mergeComments(commentsRef.current, incoming);
    setComments(commentsRef.current);
  }, []);

  /**
   * Access to this complaint is gone. Drop everything already loaded so nothing the viewer
   * can no longer see stays in memory or on screen. The draft is deliberately kept.
   */
  const enterNotFound = useCallback(() => {
    commentsRef.current = [];
    needsTailRef.current = false;
    setComments([]);
    setTotal(null);
    setLastPageFull(false);
    setLoadMoreError(null);
    setLoadingMore(false);
    setSendError(null);
    setLoadState('not_found');
  }, []);

  // Disabling the textarea while sending drops its focus; give it back afterwards.
  useEffect(() => {
    if (!sending && refocusRef.current) {
      refocusRef.current = false;
      textareaRef.current?.focus();
    }
  }, [sending]);

  /** Queue a page-fetching task behind any that is already running. */
  const runFetch = useCallback((task: () => Promise<void>): Promise<void> => {
    const tracked: Promise<void> = (pendingFetchRef.current ?? Promise.resolve())
      .then(task)
      .catch(() => undefined)
      .finally(() => {
        if (pendingFetchRef.current === tracked) pendingFetchRef.current = null;
      });
    pendingFetchRef.current = tracked;
    return tracked;
  }, []);

  /**
   * Fetch the page after what is on screen, or (untilEnd) every remaining page. Returns true
   * when it finished without error. Pages are merged by id, so overlap cannot duplicate a comment.
   */
  const fetchPages = useCallback(
    async (generation: number, untilEnd: boolean, failurePrefix: string): Promise<boolean> => {
      setLoadingMore(true);
      setLoadMoreError(null);
      try {
        for (;;) {
          const page = await getCommentsApi(complaintId, audience, { offset: commentsRef.current.length });
          if (generation !== generationRef.current) return false;
          const before = commentsRef.current.length;
          commit(page.items);
          setTotal(page.total);
          setLastPageFull(page.items.length >= COMMENT_PAGE_SIZE);
          const loaded = commentsRef.current.length;
          const reachedEnd =
            page.items.length < COMMENT_PAGE_SIZE || (page.total !== null && loaded >= page.total) || loaded === before;
          if (!untilEnd || reachedEnd) return true;
        }
      } catch (err) {
        if (generation !== generationRef.current) return false;
        if (isNotFound(err)) enterNotFound();
        else setLoadMoreError(`${failurePrefix}${errorMessage(err, '')}`.trim());
        return false;
      } finally {
        if (generation === generationRef.current) setLoadingMore(false);
      }
    },
    [audience, commit, complaintId, enterNotFound],
  );

  const loadMore = useCallback(() => {
    if (pendingFetchRef.current) return;
    const generation = generationRef.current;
    const untilEnd = needsTailRef.current;
    void runFetch(async () => {
      const ok = await fetchPages(
        generation,
        untilEnd,
        untilEnd ? "Your comment was sent, but the latest messages couldn't be loaded. " : "Couldn't load more comments. ",
      );
      if (ok && untilEnd && generation === generationRef.current) needsTailRef.current = false;
    });
  }, [fetchPages, runFetch]);

  /**
   * After posting on a thread that is not fully loaded, the new comment belongs at the very
   * end, past pages that are not on screen. Bring in everything between, so the new comment
   * shows in order and replies sent meanwhile are not hidden behind "Load more".
   */
  const catchUpAfterPost = useCallback(
    (generation: number, created: CommentOut) => {
      needsTailRef.current = true;
      void runFetch(async () => {
        const ok = await fetchPages(
          generation,
          true,
          "Your comment was sent, but the latest messages couldn't be loaded. ",
        );
        if (ok && generation === generationRef.current) {
          needsTailRef.current = false;
          commit([created]);
        }
      });
    },
    [commit, fetchPages, runFetch],
  );

  // The server validates the stripped body and counts Unicode characters, so do the same here.
  const trimmed = draft.trim();
  const characterCount = useMemo(() => countCharacters(trimmed), [trimmed]);
  const overBy = characterCount - COMMENT_MAX_LENGTH;
  const overLimit = overBy > 0;
  const canSend = trimmed.length > 0 && !overLimit && !sending;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSend || sendingRef.current) return;

    const generation = generationRef.current;
    sendingRef.current = true;
    setSending(true);
    setSendError(null);

    try {
      const created = await postCommentApi(complaintId, audience, trimmed);
      if (generation !== generationRef.current) return;

      // Sent: the draft is done with, whatever happens to the refresh below.
      setDraft('');
      refocusRef.current = true;
      setTotal((prev) => (prev === null ? null : prev + 1));
      if (hasMoreRef.current) {
        // Earlier pages are not all on screen, so appending would put the new comment
        // in the wrong place. Catch up to the end of the thread instead.
        catchUpAfterPost(generation, created);
      } else {
        commit([created]);
      }
    } catch (err) {
      if (generation !== generationRef.current) return;
      if (isNotFound(err)) {
        // Access changed. The unsent text stays in `draft` and is offered for copying.
        enterNotFound();
      } else {
        // The typed text stays in the box so nothing has to be retyped.
        setSendError(errorMessage(err, "Couldn't send your comment. Try again."));
        refocusRef.current = true;
      }
    } finally {
      // If the thread changed meanwhile, the reset effect already cleared this.
      if (generation === generationRef.current) {
        sendingRef.current = false;
        setSending(false);
      }
    }
  }

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopyState('copied');
      return;
    } catch {
      // Clipboard API missing or blocked; fall back to selecting the text and a copy command.
    }
    const box = keptDraftRef.current;
    let copied = false;
    if (box) {
      box.focus();
      box.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }
    setCopyState(copied ? 'copied' : 'manual');
  }

  const sectionClass = ['comments', className].filter(Boolean).join(' ');
  const titleClass = ['comments__title', headingLevel === 2 && 'detail-section__title'].filter(Boolean).join(' ');

  return (
    <section className={sectionClass} aria-labelledby={headingId}>
      <Heading id={headingId} className={titleClass}>
        Comments
      </Heading>

      {loadState === 'loading' ? (
        <div className="comments__loading" aria-busy="true" aria-label="Loading comments">
          <Skeleton width="100%" height={52} />
          <Skeleton width="100%" height={52} />
        </div>
      ) : loadState === 'not_found' ? (
        <>
          <p className="comments__unavailable" role="status">
            Comments aren't available for this complaint. It may have been removed, or you may not have access to it.
          </p>
          {draft.trim() ? (
            <div className="comments__kept">
              <p className="comments__kept-note">Your comment wasn't sent. You can copy it before you leave this page.</p>
              <label htmlFor={keptDraftId} className="field__label">
                Your unsent comment
              </label>
              <textarea
                ref={keptDraftRef}
                id={keptDraftId}
                className="input input--textarea"
                readOnly
                rows={4}
                value={draft}
                onFocus={(event) => event.currentTarget.select()}
              />
              <div className="comments__actions comments__actions--start">
                <Button size="sm" variant="secondary" onClick={() => void copyDraft()}>
                  Copy comment
                </Button>
                <span className="comments__copy-status" role="status">
                  {copyState === 'copied'
                    ? 'Copied to clipboard.'
                    : copyState === 'manual'
                      ? "Couldn't copy automatically. Select the text above and copy it."
                      : ''}
                </span>
              </div>
            </div>
          ) : null}
        </>
      ) : loadState === 'error' ? (
        <Alert
          tone="error"
          title="Couldn't load comments"
          action={
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => setReloadKey((k) => k + 1)}>
              Retry
            </Button>
          }
        >
          {loadError}
        </Alert>
      ) : (
        <>
          {comments.length === 0 ? (
            <div className="comments__empty">
              <p className="comments__empty-title">No comments yet</p>
              <p className="comments__empty-text">
                Messages between you and {otherParty} about this complaint will appear here.
              </p>
            </div>
          ) : (
            <ol className="comment-list" aria-label="Comments, oldest first">
              {comments.map((comment) => {
                const label = commentAuthorLabel(comment);
                return (
                  <li key={comment.id} className={`comment comment--${comment.is_mine ? 'mine' : 'other'}`}>
                    <div className="comment__meta">
                      <span className="comment__author">{label}</span>
                      {!comment.is_mine && comment.author_name ? (
                        <span className="comment__name">{comment.author_name}</span>
                      ) : null}
                      <time className="comment__time" dateTime={comment.created_at}>
                        {formatDateTime(comment.created_at)}
                      </time>
                    </div>
                    <p className="comment__body">{comment.body}</p>
                  </li>
                );
              })}
            </ol>
          )}

          {hasMore || loadMoreError ? (
            <div className="comments__more">
              {loadMoreError ? (
                <Alert tone="error" title="Couldn't load the rest of the thread">
                  {loadMoreError}
                </Alert>
              ) : null}
              {hasMore ? (
                <Button size="sm" variant="secondary" loading={loadingMore} onClick={loadMore}>
                  Load more comments
                </Button>
              ) : null}
            </div>
          ) : null}

          <form className="comments__form" onSubmit={handleSubmit} noValidate>
            <TextAreaField
              ref={textareaRef}
              label="Add a comment"
              name="comment"
              required
              rows={3}
              // No native maxlength: it counts UTF-16 units, so 600 emoji would be cut to 500.
              // The limit is enforced below by Unicode characters, and nothing is ever truncated.
              counterMax={COMMENT_MAX_LENGTH}
              countWith={(text) => countCharacters(text.trim())}
              showCounter
              error={
                overLimit
                  ? `Comments are limited to ${COMMENT_MAX_LENGTH} characters. Remove ${overBy} to send.`
                  : null
              }
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={sending}
              placeholder={`Write a message to ${otherParty}…`}
              hint="Comments can't be edited or deleted once sent."
            />

            {sendError ? (
              <Alert tone="error" title="Comment not sent">
                {sendError}
              </Alert>
            ) : null}

            <div className="comments__actions">
              <Button type="submit" loading={sending} disabled={!canSend}>
                {sending ? 'Sending…' : 'Post comment'}
              </Button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
