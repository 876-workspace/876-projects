'use client'

import Link from 'next/link'
import { useId, useState, type ReactNode } from 'react'
import { cn } from '../../lib/utils.js'
import { ChevronRightIcon, XIcon } from '@/components/ui/icons'

import {
  StatusDot,
  toneForStateCategory,
} from '@/design-system/data/status-dot'

/**
 * Collapsible rail section for the record-detail sticky rail. Replaces the
 * shared RailSection on migrated routes.
 */
export function ProjectsRailSection({
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  title: string
  summary?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()

  return (
    <section className="border-line border-t first:border-t-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((current) => !current)}
          className="focus-visible:outline-info hover:bg-fg/[0.04] text-small flex h-10 w-full cursor-pointer items-center gap-2 px-3.5 text-left font-medium focus-visible:outline-2 focus-visible:-outline-offset-2"
        >
          <ChevronRightIcon
            aria-hidden="true"
            className={cn(
              'text-fg-muted size-3.5 shrink-0 transition-transform motion-reduce:transition-none',
              open && 'rotate-90'
            )}
          />
          <span className="text-fg">{title}</span>
          <span className="text-fg-muted text-caption ml-auto min-w-0 truncate font-normal">
            {summary}
          </span>
        </button>
      </h3>
      <div id={id} hidden={!open} className="px-3.5 pt-0.5 pb-3.5">
        {children}
      </div>
    </section>
  )
}

/**
 * One referenced work item inside a rail section: state dot, identifier,
 * title, optional trailing node and remove action.
 */
export function ProjectsIssueRefRow({
  identifier,
  title,
  href,
  stateCategory,
  stateName,
  waiting = false,
  trailing,
  onRemove,
}: {
  identifier: string
  title: string
  href: string
  stateCategory: string
  stateName?: string
  waiting?: boolean
  trailing?: ReactNode
  onRemove?: () => void
}) {
  const label = stateName ?? stateCategory
  return (
    <div className="group hover:bg-fg/[0.04] text-small flex min-h-9 min-w-0 items-center gap-2 rounded-lg px-1.5">
      <StatusDot
        tone={toneForStateCategory(stateCategory, waiting)}
        label={label}
      />
      <Link
        href={href}
        className="focus-visible:outline-info text-caption shrink-0 rounded-sm font-mono hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {identifier}
      </Link>
      <Link
        href={href}
        title={title}
        className="focus-visible:outline-info text-fg min-w-0 flex-1 truncate rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {title}
      </Link>
      {trailing}
      {onRemove ? (
        <button
          type="button"
          aria-label={`Remove relationship to ${identifier}`}
          onClick={onRemove}
          className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-fg/[0.06] inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
        >
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      ) : null}
    </div>
  )
}
