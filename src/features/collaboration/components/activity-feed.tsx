import Link from 'next/link'
import type { UiActivityItem } from '@/types/collaboration'
import type { ActivityAgentIdentity } from '@/features/projects/activity-agent'
import { ActivityAgentMark } from '@/features/projects/components/activity-agent-mark'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

function subjectHref(
  hrefBases: Record<UiActivityItem['subjectType'], string>,
  item: UiActivityItem
): string {
  if (item.href) return item.href
  return `${hrefBases[item.subjectType].replace(/\/+$/, '')}/${encodeURIComponent(item.subjectId)}`
}

const linkClass =
  'focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'

export function ActivityFeed({
  items,
  hrefBases,
  nextHref,
  agentActors = {},
}: {
  items: readonly UiActivityItem[]
  hrefBases: Record<UiActivityItem['subjectType'], string>
  nextHref: string | null
  agentActors?: Readonly<Record<string, ActivityAgentIdentity>>
}) {
  const days = new Map<string, UiActivityItem[]>()
  for (const item of items) {
    const day = new Date(item.createdAt * 1000).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
    const group = days.get(day)
    if (group) group.push(item)
    else days.set(day, [item])
  }

  return (
    <section
      data-slot="activity-feed"
      aria-label="Activity"
      className="flex flex-col gap-4"
    >
      {items.length === 0 ? (
        <p className="text-fg-muted text-small py-12 text-center">
          No activity yet
        </p>
      ) : (
        Array.from(days, ([day, entries]) => (
          <section key={day} aria-label={day}>
            <Card>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>
                  {day}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="border-line border-l">
                  {entries.map((item) => (
                    <li
                      key={item.id}
                      className="text-small relative pb-4 pl-5 last:pb-0"
                    >
                      <span className="bg-fg-muted absolute top-1.5 -left-[3px] size-1.5 rounded-full" />
                      <div className="text-fg-muted text-caption">
                        {item.kind}
                      </div>
                      <Link
                        href={subjectHref(hrefBases, item)}
                        className={`${linkClass} text-fg font-medium`}
                      >
                        {item.subjectLabel}
                      </Link>
                      <p className="text-fg mt-0.5">{item.summary}</p>
                      {item.actorLabel !== null ? (
                        <p className="text-fg-muted text-caption mt-0.5 flex items-center gap-1.5">
                          {agentActors[item.id] ? (
                            <ActivityAgentMark
                              iconKey={agentActors[item.id]!.iconKey}
                              name={agentActors[item.id]!.iconName}
                            />
                          ) : null}
                          <span>{item.actorLabel}</span>
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </section>
        ))
      )}
      {nextHref !== null ? (
        <Link href={nextHref} className={`${linkClass} text-small font-medium`}>
          Load more
        </Link>
      ) : null}
    </section>
  )
}
