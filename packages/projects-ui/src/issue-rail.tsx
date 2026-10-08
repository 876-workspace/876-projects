'use client'

import Link from 'next/link'
import { useId, useState, type ReactNode } from 'react'

import { Button } from '@876/ui/button'
import { ChevronRightIcon, XIcon } from '@876/ui/icons'

export function stateDotClass(category: string, waiting = false): string {
  if (waiting) return 'bg-warning'
  switch (category) {
    case 'backlog':
    case 'todo':
      return 'bg-muted-foreground/60'
    case 'in-progress':
      return 'bg-info'
    case 'completed':
      return 'bg-success'
    case 'canceled':
      return 'bg-muted-foreground/40'
    default:
      return 'bg-muted-foreground/60'
  }
}

export function RailSection({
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
    <section className="border-t border-[var(--876-surface-border)] first:border-t-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((current) => !current)}
          className="hover:bg-muted/50 focus-visible:outline-primary flex h-10 w-full items-center gap-2 px-4 text-left text-[0.8125rem] font-semibold focus-visible:outline-2 focus-visible:outline-offset-[-2px] max-[900px]:h-11"
        >
          <ChevronRightIcon
            aria-hidden="true"
            className={`text-muted-foreground size-4 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
          />
          <span>{title}</span>
          <span className="text-muted-foreground ml-auto min-w-0 truncate text-xs font-normal">
            {summary}
          </span>
        </button>
      </h3>
      <div id={id} hidden={!open} className="px-4 pt-1 pb-4">
        {children}
      </div>
    </section>
  )
}

export type IssueRefRowProps = {
  identifier: string
  title: string
  href: string
  stateCategory: string
  stateName?: string
  waiting?: boolean
  trailing?: ReactNode
  onRemove?: () => void
}

export function IssueRefRow({
  identifier,
  title,
  href,
  stateCategory,
  stateName,
  waiting = false,
  trailing,
  onRemove,
}: IssueRefRowProps) {
  const label = stateName ?? stateCategory
  return (
    <div className="group hover:bg-muted/50 flex min-h-8 min-w-0 items-center gap-2 rounded-md text-[0.8125rem] max-[900px]:min-h-9">
      <span
        aria-label={waiting ? `${label}, waiting` : label}
        title={waiting ? `${label}, waiting` : label}
        className={`size-2 shrink-0 rounded-full ${stateDotClass(stateCategory, waiting)}`}
      />
      <Link
        href={href}
        className="text-info shrink-0 font-mono text-xs hover:underline"
      >
        {identifier}
      </Link>
      <Link
        href={href}
        title={title}
        className="text-foreground min-w-0 flex-1 truncate hover:underline"
      >
        {title}
      </Link>
      {trailing}
      {onRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove relationship to ${identifier}`}
          onClick={onRemove}
          className="size-7 shrink-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
        >
          <XIcon aria-hidden="true" className="size-3.5" />
        </Button>
      ) : null}
    </div>
  )
}
