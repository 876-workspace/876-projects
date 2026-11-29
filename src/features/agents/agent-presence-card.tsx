'use client'

import type { AgentSession } from '@876/projects/contracts'
import { toPresenceCard } from '@/features/agents/presence/adapter'
import { LiveScopeCard } from '@/features/agents/presence/live-scope-card'

/** Live card for one agent-session tree; descendants render as subagents. */
export function AgentPresenceCard({
  session,
  now,
  projectName,
  onSelect,
}: {
  session: AgentSession
  now: number
  projectName?: string | null
  onSelect: (id: string) => void
}) {
  return (
    <li className="py-2">
      <LiveScopeCard
        model={toPresenceCard(session, now, projectName)}
        now={now}
        onSelect={onSelect}
      />
    </li>
  )
}
