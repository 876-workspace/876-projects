import type { AgentExecution } from '@876/projects/contracts'
import Link from 'next/link'
import { Avatar, AvatarFallback } from '@876/ui/avatar'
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
        <Avatar size="sm">
          <AvatarFallback>{name.slice(0, 2)}</AvatarFallback>
        </Avatar>
        {name}
      </span>
    )
  }
  return (
    <span>
      {executionId ? (
        <Link
          className="underline"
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
