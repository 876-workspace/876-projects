'use client'

import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'
import { cn } from '@/lib/utils'
import { isCatalogModelKey } from './format'
import { ModelHoverCard } from './model-hover-card'

export type ModelNameProps = {
  modelKey: string | null
  rawModelIdentifier?: string | null
  inCatalog?: boolean
  effort?: string | null
  name?: string | null
  iconKey?: string | null
  developerLogoKey?: string | null
  size?: 14 | 16 | 20
  showEffort?: boolean
  className?: string
}

export function ModelName({
  modelKey,
  rawModelIdentifier = null,
  inCatalog,
  effort = null,
  name = null,
  iconKey = null,
  developerLogoKey = null,
  size = 16,
  showEffort = true,
  className,
}: ModelNameProps) {
  const trimmedKey = modelKey?.trim() || null
  const trimmedRaw = rawModelIdentifier?.trim() || null
  const trimmedEffort = effort?.trim() || null
  const rawIdentifier = trimmedRaw ?? trimmedKey
  const canLink = inCatalog !== false && isCatalogModelKey(trimmedKey)
  const displayName = canLink
    ? name?.trim() || trimmedKey || trimmedRaw || 'Unknown model'
    : name?.trim() || trimmedRaw || trimmedKey || 'Unknown model'

  const explicitModelIconKey = iconKey?.trim().startsWith('models/')
    ? iconKey
    : null
  const resolvedIconKey =
    resolveModelLogoKey({
      model: trimmedKey ?? trimmedRaw ?? name,
      iconKey: explicitModelIconKey,
    }) ??
    resolveModelLogoKey({ model: trimmedRaw }) ??
    resolveModelLogoKey({ model: name }) ??
    resolveModelLogoKey({ developerLogoKey, iconKey })

  const effortSuffix =
    showEffort && trimmedEffort ? (
      <span
        data-slot="model-effort"
        className="text-fg-muted shrink-0 font-normal"
      >
        · {trimmedEffort}
      </span>
    ) : null

  if (!canLink) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                data-slot="model-name"
                data-unknown="true"
                tabIndex={0}
                className={cn(
                  'inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle',
                  className
                )}
              />
            }
          >
            {resolvedIconKey ? (
              <AiBrandIcon
                iconKey={resolvedIconKey}
                name={displayName}
                size={size}
              />
            ) : null}
            <span className="min-w-0 truncate">{displayName}</span>
            {effortSuffix}
          </TooltipTrigger>
          <TooltipContent>
            {rawIdentifier && rawIdentifier !== displayName ? (
              <span className="flex flex-col gap-0.5">
                <span>Unknown model</span>
                <code className="font-mono text-[11px]">{rawIdentifier}</code>
              </span>
            ) : (
              'Unknown model'
            )}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }

  const catalogKey = trimmedKey!
  const href = `/runs/ai-catalog/models/${encodeURIComponent(catalogKey)}`

  return (
    <span
      data-slot="model-name"
      className={cn(
        'inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle',
        className
      )}
    >
      <ModelHoverCard
        modelKey={catalogKey}
        fallbackName={displayName}
        fallbackIconKey={resolvedIconKey}
        href={href}
        className="focus-visible:outline-info inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {resolvedIconKey ? (
          <AiBrandIcon
            iconKey={resolvedIconKey}
            name={displayName}
            size={size}
          />
        ) : null}
        <span className="min-w-0 truncate">{displayName}</span>
      </ModelHoverCard>
      {effortSuffix}
    </span>
  )
}
