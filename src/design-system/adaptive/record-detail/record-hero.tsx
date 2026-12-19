import { Children, type ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { Badge } from '@/design-system/primitives/badge'
import type { ToneName } from '@/design-system/primitives/tone'

/** A record's status pill. Leave it out when the record is in its normal state. */
export type RecordStatus = { label: string; tone?: ToneName }

/**
 * The record's identity (D06, DESIGN rule 8): the avatar or logo, the name as
 * the page's one `<h1>` (two lines at most on a phone), a status pill only
 * when the record is not in its normal state, and one meta row. One tree at
 * every size: the media sits left of the name and status, and the meta row
 * starts at the page gutter under them, wrapping rather than clipping.
 */
export function RecordHero({
  media,
  title,
  status,
  meta,
  className,
}: {
  /** An avatar or logo, sized by the hero. */
  media?: ReactNode
  title: ReactNode
  status?: RecordStatus | null
  /** Short facts for the meta row; empty entries are dropped. */
  meta?: ReactNode[]
  className?: string
}) {
  const facts = Children.toArray(meta).filter(Boolean)

  return (
    <div
      data-slot="record-hero"
      data-media={media ? 'true' : 'false'}
      className={cn('ds-record-hero', className)}
    >
      {media ? (
        <div data-slot="record-hero-media" className="ds-record-hero-media">
          {media}
        </div>
      ) : null}
      <div data-slot="record-hero-identity" className="ds-record-hero-identity">
        <h1 className="ds-record-hero-title">{title}</h1>
        {status ? (
          <Badge
            data-slot="record-hero-status"
            tone={status.tone}
            className="ds-record-hero-status"
          >
            {status.label}
          </Badge>
        ) : null}
      </div>
      {facts.length > 0 ? (
        <p data-slot="record-hero-meta" className="ds-record-hero-meta">
          {facts.map((fact, index) => (
            <span key={index} className="ds-record-hero-fact">
              {fact}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  )
}
