import type { AgentExecution } from '@876/projects/contracts'
import { resolveExecutionAttribution } from '../lib/execution-attribution'
import { AiMark } from './ai-mark'

export function ExecutionAttribution({
  execution,
}: {
  execution: AgentExecution
}) {
  const attribution = resolveExecutionAttribution(execution)
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-center gap-2 font-medium">
        <AiMark
          iconKey={attribution.model.iconKey}
          name={attribution.model.name}
        />
        <span className="break-words">{attribution.model.name}</span>
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <AiMark
          iconKey={attribution.harness.iconKey}
          name={attribution.harness.name}
        />
        <span>{attribution.harness.name}</span>
        {attribution.route.name && attribution.route.key !== 'native' ? (
          <span>via {attribution.route.name}</span>
        ) : null}
        <span className="capitalize">{attribution.role}</span>
      </div>
    </div>
  )
}
