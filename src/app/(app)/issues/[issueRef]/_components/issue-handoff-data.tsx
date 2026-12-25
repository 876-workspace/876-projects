import Link from 'next/link'
import {
  WORK_HANDOFF_LIST_MAX,
  type WorkHandoff,
} from '@876/projects/contracts'

import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Badge } from '@/design-system/primitives/badge'
import { HANDOFF_ITEM_STATUS } from '@/features/agents/handoffs/handoff-status'
import { projects } from '@/lib/clients/projects'

const HELD = new Set(['waiting', 'working', 'blocked'])

/** The Briefs of this Issue that a cloud agent still holds, in handoff order. */
function heldItems(handoffs: readonly WorkHandoff[], issueRef: string) {
  return handoffs.flatMap((handoff) =>
    handoff.items
      .filter(
        (item) => item.issueKeys.includes(issueRef) && HELD.has(item.status)
      )
      .map((item) => ({ handoff, item }))
  )
}

/** Says which cloud agent has work of this Issue, and what it last reported. */
export async function IssueHandoffData({
  orgId,
  issueRef,
}: {
  orgId: string
  issueRef: string
}) {
  const result = await projects.delivery.workHandoffs.list(orgId, {
    state: 'open',
    limit: WORK_HANDOFF_LIST_MAX,
  })
  if (result.error)
    return (
      <Callout tone="warning" label="Work outside 876 could not be loaded">
        {result.error.message}
      </Callout>
    )
  const held = heldItems(result.data.data, issueRef)
  if (held.length === 0) return null
  return (
    <Card>
      <CardContent>
        <ul aria-label="Working outside 876" className="divide-line divide-y">
          {held.map(({ handoff, item }) => (
            <li
              key={`${handoff.id}-${item.position}`}
              className="min-w-0 space-y-1 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="text-fg text-small font-medium">
                  With {handoff.harnessName}
                </span>
                <Badge
                  variant="dot"
                  tone={HANDOFF_ITEM_STATUS[item.status].tone}
                >
                  {HANDOFF_ITEM_STATUS[item.status].label}
                </Badge>
              </div>
              <p className="text-fg-muted text-small break-words whitespace-pre-wrap">
                {item.message ?? 'No update yet'}
              </p>
              <Link
                href="/agents"
                className="text-info text-caption focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                View in Agents
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
