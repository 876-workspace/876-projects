import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'
import { AiMark } from '@/features/delivery/components/ai-mark'

export function ExecutionIdentity({
  execution,
  detailed = false,
}: {
  execution: ActiveExecutionSummary
  detailed?: boolean
}) {
  const config = execution.runtimeConfiguration
  const fallback = resolveExecutionAttribution({
    ...execution,
    modelKey: config?.model.modelKey ?? execution.modelKey,
    rawModelIdentifier:
      config?.model.rawIdentifier ?? execution.rawModelIdentifier,
    harnessKey: config?.harness.harnessKey ?? execution.harnessKey,
  })
  const model = fallback.model.name
  const harness = execution.harnessName ?? fallback.harness.name
  const modelIconKey = execution.modelIconKey ?? fallback.model.iconKey
  const harnessIconKey = execution.harnessIconKey ?? fallback.harness.iconKey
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
      <AiMark
        iconKey={modelIconKey}
        name={model}
        className="mt-0.5 size-4 shrink-0"
      />
      <div className="min-w-0 break-words">
        <p className="text-fg font-medium">
          {model} <span className="text-fg-muted font-normal">· {label}</span>
        </p>
        <p className="text-fg-muted flex items-center gap-1.5">
          <AiMark
            iconKey={harnessIconKey}
            name={harness}
            className="size-3.5"
          />
          {harness}, {execution.role}
        </p>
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
