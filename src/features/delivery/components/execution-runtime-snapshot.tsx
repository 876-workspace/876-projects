import type {
  AiExecutionOption,
  ExecutionConfiguration,
} from '@876/projects/contracts'
import { ModelName } from '@/ai/catalog/model-name'

function prettifyKey(key: string): string {
  return key
    .split('.')
    .map((part) =>
      part
        .split('-')
        .map((word) => word.slice(0, 1).toUpperCase() + word.slice(1))
        .join(' ')
    )
    .join(' · ')
}

function provenanceLabel(option: AiExecutionOption): string {
  switch (option.source) {
    case 'explicit':
      return 'Explicit'
    case 'model-identifier':
      return 'From model name'
    case 'model-default':
      return 'Model default'
    case 'harness-default':
      return 'Harness default'
    case 'provider-default':
      return 'Provider default'
    case 'project-default':
      return 'Project default'
    case 'inherited':
      return 'Inherited'
    case 'fallback':
      return 'Fallback'
    case 'unsupported':
      return 'Unsupported'
    case 'unreported':
      return 'Not reported'
  }
}

function optionValueText(option: AiExecutionOption): string {
  if (option.source === 'unsupported')
    return 'Not supported by this runtime/model'
  const effective = option.effectiveValue ?? option.requestedValue
  if (effective === null || effective === undefined) return 'Not reported'
  const raw =
    option.rawKey &&
    option.requestedValue !== null &&
    option.requestedValue !== undefined &&
    option.requestedValue !== effective
      ? ` (raw ${option.rawKey}: ${option.requestedValue})`
      : ''
  return `${effective}${raw}`
}

export function ExecutionRuntimeSnapshot({
  configuration,
  canonicalModelKey = null,
}: {
  configuration: ExecutionConfiguration | null | undefined
  canonicalModelKey?: string | null
}) {
  if (!configuration)
    return <p className="text-fg-muted text-small">Not recorded</p>
  const { model, harness, route, options } = configuration
  return (
    <div className="min-w-0">
      <dl className="grid gap-x-8 sm:grid-cols-2">
        <div className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2">
          <dt className="text-fg-muted text-caption shrink-0">Model</dt>
          <dd className="text-fg min-w-0 text-right text-xs font-medium break-words">
            {model.modelKey || model.rawIdentifier ? (
              <ModelName
                modelKey={canonicalModelKey ?? model.modelKey ?? null}
                rawModelIdentifier={model.rawIdentifier ?? null}
                showEffort={false}
                size={14}
              />
            ) : (
              'Not recorded'
            )}
          </dd>
        </div>
        <div className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2">
          <dt className="text-fg-muted text-caption shrink-0">Harness</dt>
          <dd className="text-fg min-w-0 text-right text-xs font-medium break-words">
            {harness.harnessKey ?? 'Not recorded'}
            {harness.version ? ` ${harness.version}` : ''}
          </dd>
        </div>
        {harness.controllerHarnessKey ? (
          <div className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2">
            <dt className="text-fg-muted text-caption shrink-0">Controller</dt>
            <dd className="text-fg min-w-0 text-right text-xs font-medium break-words">
              {harness.controllerHarnessKey}
            </dd>
          </div>
        ) : null}
        <div className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2">
          <dt className="text-fg-muted text-caption shrink-0">Route</dt>
          <dd className="text-fg min-w-0 text-right text-xs font-medium break-words">
            {route.routeKey ?? 'Not recorded'}
          </dd>
        </div>
        {options.map((option) => (
          <div
            key={`${option.semanticKey}:${option.rawKey ?? ''}`}
            className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2"
          >
            <dt className="text-fg-muted text-caption shrink-0">
              {prettifyKey(option.semanticKey)}
            </dt>
            <dd className="text-fg min-w-0 text-right text-xs break-words">
              <span className="font-medium">{optionValueText(option)}</span>{' '}
              <span className="text-fg-muted">{provenanceLabel(option)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
