'use client'

import type { Execution } from '@876/projects/contracts'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'

export function formatExecutionEffortSummary(
  execution: Pick<
    Execution,
    | 'reasoningCanonical'
    | 'reasoningEffort'
    | 'rawReasoningEffort'
    | 'launchProvenance'
    | 'runtimeConfiguration'
  >
): { label: string; fromModelName: boolean } {
  const requested = execution.launchProvenance?.requestedEffort?.trim() || null
  const effective = execution.reasoningCanonical?.trim() || null
  const fromModelName = Boolean(
    execution.runtimeConfiguration?.options?.some(
      (option) =>
        (option.semanticKey === 'reasoning.effort' ||
          option.semanticKey === 'reasoning.thinking-level') &&
        option.source === 'model-identifier'
    )
  )

  if (
    requested &&
    effective &&
    requested.toLowerCase() !== effective.toLowerCase()
  ) {
    return {
      label: `Requested ${requested}, ran ${effective}`,
      fromModelName,
    }
  }

  return {
    label:
      effective ??
      requested ??
      execution.reasoningEffort ??
      execution.rawReasoningEffort ??
      'Not recorded',
    fromModelName,
  }
}

export function ExecutionEffortDisplay({
  execution,
}: {
  execution: Pick<
    Execution,
    | 'reasoningCanonical'
    | 'reasoningEffort'
    | 'rawReasoningEffort'
    | 'launchProvenance'
    | 'runtimeConfiguration'
  >
}) {
  const { label, fromModelName } = formatExecutionEffortSummary(execution)

  if (!fromModelName) {
    return <span>{label}</span>
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              tabIndex={0}
              className="cursor-help underline decoration-dotted underline-offset-2"
            />
          }
        >
          {label}
        </TooltipTrigger>
        <TooltipContent>from model name</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
