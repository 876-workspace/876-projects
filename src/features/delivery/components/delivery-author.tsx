import type { Execution } from '@876/projects/contracts'
import Link from 'next/link'
import { AiBrandIcon } from '../../../ai/branding/react/ai-brand-icon.js'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/components/popover'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'
import { personLabel } from '@/lib/people/display'

function UserMark({
  userId,
  userLabels,
}: {
  userId: string
  userLabels: Readonly<Record<string, string>>
}) {
  const name = personLabel(userLabels, userId, 'Unknown')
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
 * with neither recorded discloses unavailable legacy provenance.
 */
export function DeliveryAuthor({
  execution,
  executionId,
  userId,
  userLabels = {},
}: {
  execution: Execution | null
  executionId: string | null
  userId: string | null
  userLabels?: Readonly<Record<string, string>>
}) {
  const attribution = execution ? resolveExecutionAttribution(execution) : null
  const ai =
    execution && attribution ? (
      <Popover>
        <PopoverTrigger className="focus-visible:outline-info inline-flex cursor-pointer items-center gap-1 rounded-sm">
          <AiBrandIcon
            iconKey={attribution.harness.iconKey}
            name={attribution.harness.name}
            className="!size-4"
          />
          <span>via {attribution.harness.name}</span>
        </PopoverTrigger>
        <PopoverContent align="start" className="text-small gap-1">
          <span>{attribution.model.name}</span>
          {attribution.model.providerKey ? (
            <span>Provider: {attribution.model.providerKey}</span>
          ) : null}
          <span>Harness: {attribution.harness.name}</span>
          {execution.harnessVersion ? (
            <span>Version: {execution.harnessVersion}</span>
          ) : null}
          <Link
            href={`/delivery/executions/${encodeURIComponent(execution.id ?? executionId ?? '')}`}
          >
            View author execution
          </Link>
        </PopoverContent>
      </Popover>
    ) : executionId ? (
      <Link
        className="focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        href={`/delivery/executions/${encodeURIComponent(executionId)}`}
      >
        AI contribution · View author execution
      </Link>
    ) : null
  const user = userId ? (
    <UserMark userId={userId} userLabels={userLabels} />
  ) : null
  if (!ai && !user) return <span>Legacy document · provenance unavailable</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {user}
      {ai && user ? (
        <span aria-hidden="true" className="text-fg-muted">
          ·
        </span>
      ) : null}
      {ai}
    </span>
  )
}
