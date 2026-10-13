import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { AiExecutionIdentity } from '@876/ai-branding/react'

export function ExecutionIdentity({
  execution,
  detailed = false,
}: {
  execution: ActiveExecutionSummary
  detailed?: boolean
}) {
  const config = execution.runtimeConfiguration
  const reasoning = config?.options.find(
    (option) => option.semanticKey === 'reasoning.effort'
  )
  const effort =
    reasoning?.canonicalValue ??
    reasoning?.effectiveValue ??
    execution.rawReasoningEffort ??
    execution.reasoningEffort
  const label =
    effort == null
      ? reasoning?.source === 'unsupported'
        ? 'Unsupported'
        : 'Unreported'
      : String(effort)
  return (
    <div className="flex min-w-0 items-start gap-2 text-[13px] leading-[18px]">
      <div className="min-w-0 break-words">
        <AiExecutionIdentity
          harness={config?.harness.harnessKey ?? execution.harnessKey}
          model={
            config?.model.rawIdentifier ??
            execution.rawModelIdentifier ??
            execution.modelKey ??
            execution.modelName
          }
          role={execution.role}
        />
        {detailed ? (
          <p className="text-fg-muted text-xs">Reasoning: {label}</p>
        ) : null}
        {detailed ? (
          <dl className="text-fg-muted mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt>Presence</dt>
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
    </div>
  )
}
