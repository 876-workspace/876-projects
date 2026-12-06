'use client'

import { resolveAiIdentity } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'
import { cn } from '@/lib/utils'
import { ModelHoverCard } from './model-hover-card'

export type ModelNameProps = {
  modelKey: string | null
  rawModelIdentifier?: string | null
  effort?: string | null
  name?: string | null
  iconKey?: string | null
  size?: 14 | 16 | 20
  showEffort?: boolean
  className?: string
}

export function ModelName({
  modelKey,
  rawModelIdentifier = null,
  effort = null,
  name = null,
  iconKey = null,
  size = 16,
  showEffort = true,
  className,
}: ModelNameProps) {
  const trimmedKey = modelKey?.trim() || null
  const trimmedRaw = rawModelIdentifier?.trim() || null
  const trimmedEffort = effort?.trim() || null
  const displayName =
    name?.trim() || trimmedKey || trimmedRaw || 'Unknown model'

  const resolvedIconKey =
    iconKey ??
    resolveAiIdentity({ model: trimmedKey ?? trimmedRaw ?? name ?? undefined })
      .model.iconKey

  const effortSuffix =
    showEffort && trimmedEffort ? (
      <span
        data-slot="model-effort"
        className="text-fg-muted shrink-0 font-normal"
      >
        · {trimmedEffort}
      </span>
    ) : null

  if (!trimmedKey) {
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
            <AiBrandIcon
              iconKey={resolvedIconKey}
              name={displayName}
              size={size}
            />
            <span className="min-w-0 truncate">{displayName}</span>
            {effortSuffix}
          </TooltipTrigger>
          <TooltipContent>Unknown model</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }

  const href = `/runs/ai-catalog/models/${encodeURIComponent(trimmedKey)}`

  return (
    <span
      data-slot="model-name"
      className={cn(
        'inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle',
        className
      )}
    >
      <ModelHoverCard
        modelKey={trimmedKey}
        fallbackName={displayName}
        fallbackIconKey={resolvedIconKey}
        href={href}
        className="focus-visible:outline-info inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <AiBrandIcon
          iconKey={resolvedIconKey}
          name={displayName}
          size={size}
        />
        <span className="min-w-0 truncate">{displayName}</span>
      </ModelHoverCard>
      {effortSuffix}
    </span>
  )
}
