import type { AgentExecution } from '@876/projects/contracts'
import Link from 'next/link'
import { ExecutionAttribution } from './execution-attribution'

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
  if (execution) return <ExecutionAttribution execution={execution} />
  if (userId) {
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
  return (
    <span>
      {executionId ? (
        <Link
          className="focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          href={`/delivery/executions/${encodeURIComponent(executionId)}`}
        >
          View author execution
        </Link>
      ) : (
        'Author not recorded'
      )}
    </span>
  )
}
