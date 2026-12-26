import Link from 'next/link'

import { ActivityTimeline, type ActivityEntry } from '@/components/ui/activity'
import { Card, CardContent } from '@/design-system/data/card'

/** The newest few entries on a record's overview, with a way to the rest. */
export function RecentActivity({
  entries,
  href,
  error,
}: {
  entries: readonly ActivityEntry[]
  /** The full history; omitted where there is no page for it. */
  href?: string
  error?: string | null
}) {
  return (
    <section aria-label="Recent activity" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-fg text-small font-semibold">Recent activity</h2>
        {href ? (
          <Link className="text-info text-sm hover:underline" href={href}>
            All activity
          </Link>
        ) : null}
      </div>
      <Card>
        <CardContent>
          <ActivityTimeline
            variant="compact"
            aria-label="Recent activity"
            entries={entries}
            {...(error
              ? { state: 'error' as const }
              : { emptyMessage: 'No activity yet' })}
          />
        </CardContent>
      </Card>
    </section>
  )
}
