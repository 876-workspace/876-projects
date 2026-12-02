import Link from 'next/link'
import { Callout } from '@/design-system/data/callout'

export type IssueDuplicateNotice = {
  relation: 'duplicate-of' | 'duplicated-by'
  issue: {
    id: string
    identifier: string
    title: string
  }
}

/**
 * Explains a directed duplicate relation. Legacy undirected `duplicates` rows
 * never reach this banner; they stay in the relationships list as related.
 */
export function IssueDuplicateBanner({
  notices,
}: {
  notices: readonly IssueDuplicateNotice[]
}) {
  if (!notices.length) return null
  return (
    <div className="mb-4 space-y-2">
      {notices.map((notice) => {
        const duplicateOf = notice.relation === 'duplicate-of'
        const title = duplicateOf
          ? `Duplicate of ${notice.issue.identifier}`
          : `Duplicated by ${notice.issue.identifier}`
        return (
          <Callout
            tone="info"
            role="status"
            label={title}
            key={`${notice.relation}-${notice.issue.id}`}
          >
            {duplicateOf
              ? 'This issue is kept for its history. Continue the work on the canonical issue.'
              : 'The related issue was marked as a duplicate and kept for its history.'}{' '}
            <Link
              href={`/issues/${encodeURIComponent(notice.issue.identifier)}`}
              className="text-info text-caption mt-1 inline-block hover:underline"
            >
              Open {notice.issue.identifier}: {notice.issue.title}
            </Link>
          </Callout>
        )
      })}
    </div>
  )
}
