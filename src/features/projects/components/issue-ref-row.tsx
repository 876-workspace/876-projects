'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'

import { XIcon } from '@/components/ui/icons'
import { toneForStateCategory } from '@/features/projects/status-tones'

/**
 * One referenced work item inside a detail rail section: state dot, identifier,
 * title, optional trailing node and remove action.
 */
export function IssueRefRow({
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
  const tone = toneForStateCategory(stateCategory, waiting)
  return (
    <div className="group hover:bg-hover text-small flex min-h-9 min-w-0 items-center gap-2 rounded-control px-1.5">
      <span
        data-tone={tone}
        role="img"
        aria-label={label}
        title={label}
        className="size-1.5 shrink-0 rounded-full bg-(--tone)"
      />
      <Link
        href={href}
        className="text-caption shrink-0 rounded-sm font-mono outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
      >
        {identifier}
      </Link>
      <Link
        href={href}
        title={title}
        className="text-fg min-w-0 flex-1 truncate rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
      >
        {title}
      </Link>
      {trailing}
      {onRemove ? (
        <button
          type="button"
          aria-label={`Remove relationship to ${identifier}`}
          onClick={onRemove}
          className="text-fg-muted hover:text-fg hover:bg-hover inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
        >
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      ) : null}
    </div>
  )
}
