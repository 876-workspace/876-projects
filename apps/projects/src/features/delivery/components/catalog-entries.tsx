import Link from 'next/link'
import type {
  AiHarness,
  AiHarnessModel,
  AiModel,
  AiOrganization,
  AiProvider,
  AiRoute,
  AiProviderModel,
} from '@876/projects/contracts'

export function LifecycleBadge({
  value,
}: {
  value: string | null | undefined
}) {
  if (!value) return null
  return (
    <span className="border-line text-fg-muted rounded-full border px-2 py-0.5 text-[0.6875rem]">
      {value}
    </span>
  )
}

export function CatalogFacts({
  facts,
}: {
  facts: { label: string; value: string | null | undefined }[]
}) {
  return (
    <dl className="grid gap-x-8 sm:grid-cols-2">
      {facts
        .filter((fact) => fact.value !== null && fact.value !== undefined)
        .map((fact) => (
          <div
            key={fact.label}
            className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2"
          >
            <dt className="text-fg-muted shrink-0 text-[11.5px]">
              {fact.label}
            </dt>
            <dd className="text-fg min-w-0 text-right text-xs font-medium break-words">
              {fact.value}
            </dd>
          </div>
        ))}
    </dl>
  )
}

export function OptionDescriptorsList({
  bindings,
}: {
  bindings: (AiHarnessModel | AiProviderModel)[]
}) {
  if (bindings.length === 0)
    return (
      <p className="text-fg-muted text-[12.5px]">
        No harness exposure recorded.
      </p>
    )
  return (
    <ul className="flex flex-col gap-3">
      {bindings.map((binding) => (
        <li key={binding.id} className="min-w-0">
          <p className="text-fg text-[12.5px] font-medium">
            {'harnessKey' in binding ? (
              <Link
                href={`/delivery/ai-catalog/harnesses/${encodeURIComponent(binding.harnessKey)}`}
              >
                {binding.harnessKey}
              </Link>
            ) : (
              <Link
                href={`/delivery/ai-catalog/providers/${encodeURIComponent(binding.providerKey)}`}
              >
                {binding.providerKey}
              </Link>
            )}
            {binding.routeKey ? ` via ${binding.routeKey}` : ''}
            <span className="text-fg-muted font-normal">
              {' '}
              · {binding.rawModelIdentifier}
            </span>
          </p>
          {binding.optionDescriptors.length > 0 ? (
            <ul className="text-fg-muted mt-1 flex flex-col gap-1 text-[12px]">
              {binding.optionDescriptors.map((descriptor) => (
                <li key={`${descriptor.semanticKey}:${descriptor.rawKey}`}>
                  {descriptor.semanticKey}
                  {descriptor.rawKey
                    ? ` (raw: ${descriptor.rawKey})`
                    : ''}:{' '}
                  {descriptor.type === 'select'
                    ? descriptor.options
                        .map((option) =>
                          typeof option === 'string' ? option : option.value
                        )
                        .join(' / ')
                    : descriptor.type}
                  {descriptor.defaultValue !== null &&
                  descriptor.defaultValue !== undefined
                    ? ` (default ${String(descriptor.defaultValue)})`
                    : ''}
                  {descriptor.type === 'integer'
                    ? ` · range ${descriptor.min ?? 'unknown'}–${descriptor.max ?? 'unknown'}${descriptor.unit ? ` ${descriptor.unit}` : ''}`
                    : ''}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-fg-muted text-[12px]">
              No runtime controls recorded.
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

export type CatalogEntry =
  AiModel | AiHarness | AiProvider | AiRoute | AiOrganization
