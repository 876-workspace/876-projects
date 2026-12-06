import type { Execution } from '@876/projects/contracts'
import type { ExecutionAttributionDisplay } from '@/types/delivery-display'
import { ModelName } from '@/ai/catalog/model-name'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'
import { AiBrandIcon as AiMark } from '../../../ai/branding/react/ai-brand-icon.js'

export function AgentAttribution({
  attribution,
  compact = false,
  rawModelIdentifier = null,
}: {
  attribution: ExecutionAttributionDisplay
  compact?: boolean
  rawModelIdentifier?: string | null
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
        <ModelName
          modelKey={attribution.model.key}
          rawModelIdentifier={rawModelIdentifier}
          name={attribution.model.name}
          iconKey={attribution.model.iconKey}
          effort={reasoningEffort}
          size={14}
          className="max-w-48 font-medium"
        />
        <span aria-hidden="true" className="bg-line h-4 w-px" />
        <span className="bg-filled border-line inline-flex size-5 shrink-0 items-center justify-center rounded-md border">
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
        <ModelName
          modelKey={attribution.model.key}
          rawModelIdentifier={rawModelIdentifier}
          name={attribution.model.name}
          iconKey={attribution.model.iconKey}
          effort={reasoningEffort}
          size={16}
        />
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
    <AgentAttribution
      attribution={resolveExecutionAttribution(execution)}
      rawModelIdentifier={execution.rawModelIdentifier}
    />
  )
}
