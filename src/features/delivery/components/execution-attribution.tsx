import type { Execution } from '@876/projects/contracts'
import type { ExecutionAttributionDisplay } from '@/types/delivery-display'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'
import { AiBrandIcon as AiMark } from '../../../ai/branding/react/ai-brand-icon.js'

export function AgentAttribution({
  attribution,
  compact = false,
}: {
  attribution: ExecutionAttributionDisplay
  compact?: boolean
}) {
  // Legacy rows can carry a role outside the canonical set; it reads as null.
  const role = (attribution.role ?? 'agent')
    .replaceAll('-', ' ')
    .replace(/^\w/, (letter) => letter.toUpperCase())
  const reasoningEffort = attribution.reasoningEffort
    ? `${attribution.reasoningEffort[0]?.toLocaleUpperCase()}${attribution.reasoningEffort.slice(1)}`
    : null

  if (compact) {
    return (
      <div className="text-fg text-caption flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="bg-surface-2 border-line inline-flex size-5 shrink-0 items-center justify-center rounded-md border">
          <AiMark
            iconKey={attribution.model.iconKey}
            name={attribution.model.name}
            className="!size-3.5"
          />
        </span>
        <span
          className="max-w-40 truncate font-medium"
          title={attribution.model.name}
        >
          {attribution.model.name}
          {attribution.reasoningEffort ? ` · ${reasoningEffort}` : ''}
        </span>
        <span aria-hidden="true" className="bg-line h-4 w-px" />
        <span className="bg-surface-2 border-line inline-flex size-5 shrink-0 items-center justify-center rounded-md border">
          <AiMark
            iconKey={attribution.harness.iconKey}
            name={attribution.harness.name}
            className="!size-3.5"
          />
        </span>
        <span className="max-w-36 truncate" title={attribution.harness.name}>
          {attribution.harness.name}
        </span>
        <span className="border-line text-fg-muted rounded-full border px-2 py-0.5 text-[0.6875rem]">
          {role}
        </span>
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-1">
      <div className="text-fg flex items-center gap-2 font-medium">
        <AiMark
          iconKey={attribution.model.iconKey}
          name={attribution.model.name}
        />
        <span className="break-words">
          {attribution.model.name}
          {attribution.reasoningEffort ? ` · ${reasoningEffort}` : ''}
        </span>
      </div>
      <div className="text-fg-muted text-caption flex flex-wrap items-center gap-x-2 gap-y-1">
        <AiMark
          iconKey={attribution.harness.iconKey}
          name={attribution.harness.name}
        />
        <span>{attribution.harness.name}</span>
        {attribution.route.name && attribution.route.key !== 'native' ? (
          <span>via {attribution.route.name}</span>
        ) : null}
        <span>{role}</span>
      </div>
    </div>
  )
}

export function ExecutionAttribution({ execution }: { execution: Execution }) {
  return (
    <AgentAttribution attribution={resolveExecutionAttribution(execution)} />
  )
}
