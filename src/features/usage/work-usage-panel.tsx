'use client'

import Link from 'next/link'
import { useState } from 'react'

import { ModelName } from '@/ai/catalog/model-name'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'
import { Button } from '@/design-system/primitives/button'

import { TokenBar } from './token-bar'
import { formatAmount, formatCompactNumber } from './usage-amounts'
import { MissingFigure, UsageFiguresRow } from './usage-figures'
import {
  shareNote,
  usageNote,
  type UsageLine,
  type WorkUsage,
} from './work-usage-model'

const SHOWN_LINES = 5

function LineLabel({ line }: { line: UsageLine }) {
  if (line.model)
    return (
      <ModelName
        modelKey={line.model}
        rawModelIdentifier={line.model}
        name={line.model}
        showEffort={false}
        size={14}
      />
    )
  return line.href ? (
    <Link href={line.href} className="hover:text-fg truncate hover:underline">
      {line.label}
    </Link>
  ) : (
    <span className="truncate">{line.label}</span>
  )
}

function Breakdown({ lines }: { lines: UsageLine[] }) {
  const [all, setAll] = useState(false)
  if (lines.length === 0) return null
  const shown = all ? lines : lines.slice(0, SHOWN_LINES)
  return (
    <div className="border-divider flex flex-col gap-1 border-t pt-3">
      <ul
        aria-label="Usage breakdown"
        className="divide-divider text-small flex flex-col divide-y"
      >
        {shown.map((line) => {
          const value = formatAmount(line.apiValue, line.currency)
          return (
            <li
              key={line.key}
              className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0"
            >
              <span
                className="text-fg flex min-w-0 items-center gap-1.5"
                style={{ paddingInlineStart: `${line.depth * 0.75}rem` }}
              >
                <LineLabel line={line} />
                {line.state ? (
                  <span className="text-fg-muted text-caption shrink-0">
                    {line.state}
                  </span>
                ) : null}
              </span>
              <span className="text-fg-muted shrink-0 text-right tabular-nums">
                {line.tokens === null ? (
                  <MissingFigure />
                ) : (
                  formatCompactNumber(line.tokens)
                )}
                {value ? ` · ${value}` : null}
              </span>
            </li>
          )
        })}
      </ul>
      {lines.length > SHOWN_LINES ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="self-start"
          onClick={() => setAll((current) => !current)}
        >
          {all ? 'Show fewer' : 'Show all'}
        </Button>
      ) : null}
    </div>
  )
}

/** What some work used: a run, a session, a Brief, a plan, an Issue or a Goal. */
export function WorkUsagePanel({
  usage,
  variant = 'card',
}: {
  usage: WorkUsage
  /** `section` stands inside a side panel that has its own frame. */
  variant?: 'card' | 'section'
}) {
  const { figures, lines, share } = usage
  const note = usageNote(figures)
  const plan = shareNote(share)
  const body = (
    <div className="flex flex-col gap-3">
      <UsageFiguresRow
        figures={figures}
        className={variant === 'section' ? 'sm:grid-cols-2' : undefined}
      />
      {plan ? (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger
              type="button"
              className="text-small text-fg-muted cursor-help self-start text-left underline decoration-dotted underline-offset-2"
            >
              {plan.text}
            </TooltipTrigger>
            <TooltipContent>{plan.tooltip}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
      <TokenBar tokens={figures} caption="Tokens by category" />
      <Breakdown lines={lines} />
      {note ? <p className="text-caption text-fg-muted">{note}</p> : null}
    </div>
  )
  if (variant === 'section')
    return (
      <section
        aria-label="Usage"
        data-slot="work-usage-panel"
        className="border-line border-t px-3.5 py-3"
      >
        <h3 className="text-fg text-small mb-2 font-medium">Usage</h3>
        {body}
      </section>
    )
  return (
    <section aria-label="Usage" className="min-w-0">
      <Card data-slot="work-usage-panel">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Usage
          </CardTitle>
        </CardHeader>
        <CardContent>{body}</CardContent>
      </Card>
    </section>
  )
}
