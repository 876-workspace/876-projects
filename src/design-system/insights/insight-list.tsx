import type { ToneName } from '@/design-system/primitives/tone'
import { InsightListTooltipLink } from './insight-list-tooltip-link'
export type InsightListRow = {
  key: string
  href: string
  title: string
  meta?: string
  tone?: ToneName
  /** Shown on hover and focus of the row. */
  tooltip?: string
}
export type InsightListProps = {
  rows: InsightListRow[]
  maxItems?: number
  /** Shown as "See all N" under the rows; leave out when there is nowhere to go. */
  seeAllHref?: string
  emptyMessage?: string
}
export function InsightList({
  rows,
  maxItems = 5,
  seeAllHref,
  emptyMessage = 'Nothing to show.',
}: InsightListProps) {
  if (!rows.length)
    return <p className="text-small text-fg-muted">{emptyMessage}</p>
  return (
    <div data-console-ds data-slot="insight-list">
      <ul>
        {rows.slice(0, Math.max(0, maxItems)).map((row) => {
          const link = {
            href: row.href,
            className:
              'text-small flex min-h-11 items-center justify-between gap-2',
          }
          const content = (
            <>
              <span data-tone={row.tone} className="min-w-0 truncate">
                {row.tone && (
                  <span
                    aria-hidden="true"
                    className="mr-2 inline-block size-2 rounded-full bg-(--tone)"
                  />
                )}
                {row.title}
                {(row.tone === 'warning' || row.tone === 'negative') && (
                  <span className="text-fg-muted">
                    {' '}
                    · {row.tone === 'warning' ? 'Attention' : 'Failure'}
                  </span>
                )}
              </span>
              {row.meta && (
                <span className="text-fg-muted shrink-0">{row.meta}</span>
              )}
            </>
          )
          return (
            <li key={row.key}>
              {row.tooltip ? (
                <InsightListTooltipLink {...link} tooltip={row.tooltip}>
                  {content}
                </InsightListTooltipLink>
              ) : (
                <a {...link}>{content}</a>
              )}
            </li>
          )
        })}
      </ul>
      {seeAllHref && (
        <a
          href={seeAllHref}
          className="text-small inline-flex min-h-11 items-center underline"
        >
          See all {rows.length}
        </a>
      )}
    </div>
  )
}
