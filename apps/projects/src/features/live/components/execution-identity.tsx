import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { AgentRow, resolveReasoning } from './agent-row'

export function ExecutionIdentity({
  execution,
  now,
  detailed = false,
}: {
  execution: ActiveExecutionSummary
  now: number
  detailed?: boolean
}) {
  const config = execution.runtimeConfiguration
  const reasoning = config?.options.find(
    (option) => option.semanticKey === 'reasoning.effort'
  )
  const resolved = resolveReasoning(execution)
  const label =
    resolved.label ?? (resolved.unsupported ? 'Unsupported' : 'Unreported')
  return (
    <div className="min-w-0">
      <AgentRow execution={execution} now={now} />
      {detailed ? (
        <p className="text-fg-muted text-xs">Reasoning: {label}</p>
      ) : null}
      {detailed ? (
        <dl className="text-fg-muted mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt>Agent status</dt>
          <dd>
            {execution.presence?.state ?? 'offline'} (
            {execution.presence?.basis ?? 'none'})
          </dd>
          {execution.delegationDepth != null ? (
            <>
              <dt>Depth</dt>
              <dd>{execution.delegationDepth}</dd>
            </>
          ) : null}
          {config?.harness.version ? (
            <>
              <dt>Version</dt>
              <dd>{config.harness.version}</dd>
            </>
          ) : null}
          {config?.harness.controllerHarnessKey ? (
            <>
              <dt>Controller</dt>
              <dd>{config.harness.controllerHarnessKey}</dd>
            </>
          ) : null}
          {config?.route.routeKey ? (
            <>
              <dt>Route</dt>
              <dd>{config.route.routeKey}</dd>
            </>
          ) : null}
          {config?.route.rawProfile ? (
            <>
              <dt>Profile</dt>
              <dd>{config.route.rawProfile}</dd>
            </>
          ) : null}
          {config?.model.rawIdentifier ? (
            <>
              <dt>Raw model</dt>
              <dd>{config.model.rawIdentifier}</dd>
            </>
          ) : null}
          {reasoning ? (
            <>
              <dt>Source</dt>
              <dd>{reasoning.source}</dd>
            </>
          ) : null}
        </dl>
      ) : null}
    </div>
  )
}
