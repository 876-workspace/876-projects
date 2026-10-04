import type { AgentExecution } from '@876/projects/contracts'
import { resolveExecutionAttribution } from '../lib/execution-attribution'
import { AiMark } from './ai-mark'

export function ExecutionIdentityStack({
  executions,
  max = 3,
}: {
  executions: readonly AgentExecution[]
  max?: number
}) {
  return (
    <span
      className="inline-flex items-center -space-x-1.5"
      aria-label={`${executions.length} executions`}
    >
      {executions.slice(0, max).map((execution) => {
        const identity = resolveExecutionAttribution(execution)
        const name = `${identity.harness.name} ${execution.harnessVersion ?? ''} · ${identity.model.name} · ${execution.role} · Reasoning: ${execution.reasoningEffort ?? 'not recorded'} · Route: ${identity.route.name ?? 'not recorded'}`
        return (
          <span
            key={execution.id}
            tabIndex={0}
            aria-label={name}
            title={name}
            className="bg-background focus-visible:outline-primary inline-flex rounded-full border p-1 focus-visible:outline focus-visible:outline-2"
          >
            <AiMark
              iconKey={identity.harness.iconKey}
              name={identity.harness.name}
            />
            <AiMark
              iconKey={identity.model.iconKey}
              name={identity.model.name}
            />
          </span>
        )
      })}
      {executions.length > max ? (
        <span className="bg-background rounded-full border px-1 text-xs">
          +{executions.length - max}
        </span>
      ) : null}
    </span>
  )
}
