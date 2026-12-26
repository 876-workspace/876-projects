'use client'

import { useId, useState } from 'react'
import type { OutsidePullRequest, WorkHandoff } from '@876/projects/contracts'
import { resolveAiIdentity } from '@876/projects/shared/ai-branding/identity'
import { ChevronDown } from '@/components/ui/icons'
import { Badge } from '@/design-system/primitives/badge'
import { Collapse } from '@/features/agents/presence/execution-list'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { cn } from '@/lib/utils'
import { HandoffActions } from './handoff-actions'
import { HandoffItems } from './handoff-items'
import {
  currentHandoffItem,
  HANDOFF_ITEM_STATUS,
  handoffStatus,
} from './handoff-status'
import { HandoffStepMark } from './handoff-step-mark'

/** Work a cloud agent holds: what it last said, and how long ago. */
export function HandoffCard({
  handoff,
  now,
  canManage,
  onChanged,
  pullRequests,
}: {
  handoff: WorkHandoff
  now: number
  canManage: boolean
  onChanged: (handoff: WorkHandoff) => void
  /** Open pull requests of this handoff's work. */
  pullRequests?: readonly OutsidePullRequest[]
}) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const status = handoffStatus(handoff, now)
  const current = currentHandoffItem(handoff)
  const { harness } = resolveAiIdentity({ harness: handoff.harness })
  // A blocked status already carries the message.
  const message = current?.status === 'blocked' ? null : current?.message
  return (
    <li className="py-2">
      <article
        aria-labelledby={`${id}-title`}
        data-testid="handoff-card"
        className="bg-card border-line rounded-card min-w-0 border p-4"
      >
        <header className="flex min-w-0 items-start gap-2">
          <HarnessMark
            iconKey={harness.iconKey}
            name={handoff.harnessName}
            size={16}
            className="mt-0.5"
          />
          <h3
            id={`${id}-title`}
            className="text-fg text-body min-w-0 flex-1 font-semibold break-words"
          >
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={`${id}-items`}
              onClick={() => setExpanded((value) => !value)}
              className="focus-visible:outline-info flex w-full min-w-0 items-start gap-2 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span className="line-clamp-2 min-w-0">
                {handoff.harnessName} · {handoff.title}
              </span>
              <ChevronDown
                aria-hidden
                className={cn(
                  'text-fg-muted mt-0.5 size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none',
                  expanded && 'rotate-180'
                )}
              />
            </button>
          </h3>
          {canManage ? (
            <HandoffActions handoff={handoff} onChanged={onChanged} />
          ) : null}
        </header>
        <div className="mt-2 space-y-2">
          {current ? (
            <p className="text-fg text-small break-words">
              Phase {current.position} of {handoff.items.length} ·{' '}
              {current.title}
            </p>
          ) : null}
          {message ? (
            <p className="text-fg-muted text-small line-clamp-2 break-words">
              {message}
            </p>
          ) : null}
          <Badge
            variant={status.tone === 'neutral' ? 'dot' : 'pill'}
            tone={status.tone}
            data-testid="handoff-status"
            className="h-auto max-w-full whitespace-normal"
          >
            <span suppressHydrationWarning className="min-w-0 break-words">
              {status.text}
            </span>
          </Badge>
          <ol
            aria-label={`Phases of ${handoff.title}`}
            className="flex flex-wrap gap-1.5"
          >
            {handoff.items.map((item) => (
              <li key={item.position} className="inline-flex">
                <HandoffStepMark status={item.status} />
                <span className="sr-only">
                  Phase {item.position}:{' '}
                  {HANDOFF_ITEM_STATUS[item.status].label}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <Collapse open={expanded} id={`${id}-items`}>
          <div className="border-line mt-4 border-t pt-4">
            <HandoffItems
              handoff={handoff}
              now={now}
              pullRequests={pullRequests}
            />
          </div>
        </Collapse>
      </article>
    </li>
  )
}
