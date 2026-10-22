import Link from 'next/link'
import type { UiActivityItem } from '@/types/collaboration'

import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'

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
}: {
  items: readonly UiActivityItem[]
  hrefBases: Record<UiActivityItem['subjectType'], string>
  nextHref: string | null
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
        <p className="text-fg-muted py-12 text-center text-[12.5px]">
          No activity yet
        </p>
      ) : (
        Array.from(days, ([day, entries]) => (
          <section key={day} aria-label={day}>
            <ProjectsCard>
              <ProjectsSectionHeading title={day} />
              <ul className="border-line border-l">
                {entries.map((item) => (
                  <li
                    key={item.id}
                    className="relative pb-4 pl-5 text-[12.5px] last:pb-0"
                  >
                    <span className="bg-fg-subtle absolute top-1.5 -left-[3px] size-1.5 rounded-full" />
                    <div className="text-fg-muted text-[11.5px]">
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
                      <p className="text-fg-muted mt-0.5 text-[11.5px]">
                        {item.actorLabel}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </ProjectsCard>
          </section>
        ))
      )}
      {nextHref !== null ? (
        <Link
          href={nextHref}
          className={`${linkClass} text-[12.5px] font-medium`}
        >
          Load more
        </Link>
      ) : null}
    </section>
  )
}
