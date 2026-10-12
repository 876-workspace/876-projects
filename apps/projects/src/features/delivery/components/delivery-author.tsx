import type { AgentExecution } from '@876/projects/contracts'
import Link from 'next/link'
import { ExecutionAttribution } from './execution-attribution'

function UserMark({
  userId,
  userLabels,
}: {
  userId: string
  userLabels: Readonly<Record<string, string>>
}) {
  const name = userLabels[userId] ?? userId
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className="bg-surface-2 text-fg-muted inline-flex size-5 items-center justify-center rounded-full text-[9px] font-semibold"
      >
        {name.slice(0, 2)}
      </span>
      {name}
    </span>
  )
}

/**
 * Artifact authorship: the AI execution that wrote the content plus the
 * accountable user. Either side may be unknown independently; only a revision
 * with neither recorded renders as unrecorded.
 */
export function DeliveryAuthor({
  execution,
  executionId,
  userId,
  userLabels = {},
}: {
  execution: AgentExecution | null
  executionId: string | null
  userId: string | null
  userLabels?: Readonly<Record<string, string>>
}) {
  const ai = execution ? (
    <ExecutionAttribution execution={execution} />
  ) : executionId ? (
    <Link
      className="focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
      href={`/delivery/executions/${encodeURIComponent(executionId)}`}
    >
      View author execution
    </Link>
  ) : null
  const user = userId ? (
    <UserMark userId={userId} userLabels={userLabels} />
  ) : null
  if (!ai && !user) return <span>Author not recorded</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {ai}
      {ai && user ? (
        <span aria-hidden="true" className="text-fg-muted">
          ·
        </span>
      ) : null}
      {user}
    </span>
  )
}
