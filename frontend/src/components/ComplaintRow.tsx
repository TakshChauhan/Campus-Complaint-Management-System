import { Link } from '../lib/router';
import { ComplaintListItem } from '../types';
import { complaintReference, formatDate } from '../lib/format';
import { StatusBadge } from './ui';

/** One complaint in a list. The whole row links to the detail page. */
export function ComplaintRow({ item, compact = false }: { item: ComplaintListItem; compact?: boolean }) {
  return (
    <Link to={`/complaints/${item.id}`} className={['complaint-row', compact && 'complaint-row--compact'].filter(Boolean).join(' ')}>
      <div className="complaint-row__main">
        <div className="complaint-row__meta">
          <span className="complaint-row__ref">{complaintReference(item.id)}</span>
          <span className="complaint-row__dept">{item.department_name}</span>
        </div>
        <h3 className="complaint-row__title">{item.title}</h3>
        {!compact && item.description_preview ? <p className="complaint-row__preview">{item.description_preview}</p> : null}
      </div>
      <div className="complaint-row__side">
        <StatusBadge status={item.status} />
        <time className="complaint-row__date" dateTime={item.created_at}>
          {formatDate(item.created_at)}
        </time>
      </div>
    </Link>
  );
}

/**
 * Placeholder rows shaped like real complaint rows, with a moving shimmer
 * (the WhatsApp/Instagram-style loading look). Shown while a list loads or
 * refreshes after a filter change, instead of freezing the old list.
 */
export function ComplaintRowsSkeleton({ count = 4, compact = false }: { count?: number; compact?: boolean }) {
  return (
    <ul className="complaint-rows complaint-rows--skeleton" aria-busy="true" aria-label="Loading complaints">
      {Array.from({ length: count }).map((_, i) => (
        <li key={i}>
          <div className="complaint-row complaint-row--placeholder" aria-hidden="true">
            <div className="complaint-row__main">
              <div className="complaint-row__meta">
                <span className="shimmer shimmer--text" style={{ width: 54 }} />
                <span className="shimmer shimmer--text" style={{ width: 84 }} />
              </div>
              <span className="shimmer shimmer--title" style={{ width: `${55 + ((i * 17) % 30)}%` }} />
              {compact ? null : <span className="shimmer shimmer--text" style={{ width: `${70 + ((i * 11) % 25)}%` }} />}
            </div>
            <div className="complaint-row__side">
              <span className="shimmer shimmer--pill" />
              <span className="shimmer shimmer--text" style={{ width: 72 }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
