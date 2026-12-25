'use client'

import type { Baseline, BaselineComparison } from '@876/projects/contracts'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { formatDate } from '@/features/projects/format-date'
import { baselinesClient } from '@/lib/client'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Input } from '@/design-system/forms/input'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'

type Props = {
  projectId: string
  baselines: readonly Baseline[]
  selectedBaselineId: string | null
  comparison: BaselineComparison | null
  canEdit: boolean
}

/** Variance in whole days against the captured baseline; negative is earlier. */
export function formatVarianceDays(minutes: number | null): string {
  if (minutes === null) return '—'
  const days = Math.round(minutes / 1440)
  if (days === 0) return '0 d'
  return `${days > 0 ? '+' : '-'}${Math.abs(days)} d`
}

export function GanttBaselines({
  projectId,
  baselines,
  selectedBaselineId,
  comparison,
  canEdit,
}: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const [name, setName] = useState('')
  const [capturing, setCapturing] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function capture(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || capturing) return

    setCapturing(true)
    setError(null)
    const result = await baselinesClient.create(projectId, { name: trimmed })
    setCapturing(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/baseline-capture-failed',
          message: 'The baseline could not be captured.',
        }
      )
      return
    }

    setName('')
    router.replace(
      `${pathname}?baselineId=${encodeURIComponent(result.data.id)}`
    )
  }

  async function remove(baselineId: string) {
    setDeletingId(baselineId)
    setError(null)
    const result = await baselinesClient.delete(projectId, baselineId)
    setDeletingId(null)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/baseline-delete-failed',
          message: 'The baseline could not be deleted.',
        }
      )
      return
    }

    if (baselineId === selectedBaselineId) router.replace(pathname)
    else router.refresh()
  }

  return (
    <section aria-label="Baselines" className="min-w-0">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Baselines
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {canEdit ? (
              <form onSubmit={capture} className="flex items-center gap-2">
                <label className="sr-only" htmlFor="baseline-name">
                  Baseline name
                </label>
                <Input
                  id="baseline-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Baseline name"
                  maxLength={100}
                  className="w-48"
                />
                <ActionButton
                  type="submit"
                  variant="secondary"
                  busy={capturing}
                >
                  Capture baseline
                </ActionButton>
              </form>
            ) : null}
          </div>

          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="The baseline change was not saved"
            >
              {error.message}
            </Callout>
          ) : null}

          {baselines.length === 0 ? (
            <p className="text-fg-muted text-small mt-3">
              No baselines captured yet.
            </p>
          ) : (
            <ul className="divide-line mt-3 divide-y">
              {baselines.map((baseline) => (
                <li
                  key={baseline.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-fg text-small truncate font-medium">
                      {baseline.name}
                    </p>
                    <p className="text-fg-muted text-caption">
                      Captured {formatDate(baseline.capturedAt)} ·{' '}
                      {baseline.itemCount} work items
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`${pathname}?baselineId=${encodeURIComponent(baseline.id)}`}
                      aria-current={
                        baseline.id === selectedBaselineId ? 'true' : undefined
                      }
                      className="focus-visible:outline-info text-small rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      Compare {baseline.name}
                    </Link>
                    {canEdit ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={deletingId === baseline.id}
                        aria-label={`Delete ${baseline.name}`}
                        onClick={() => remove(baseline.id)}
                      >
                        Delete
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {comparison ? (
            <div className="mt-4 flex min-w-0 flex-col gap-2">
              <h3 className="text-fg text-small font-medium">
                Variance against baseline
              </h3>
              <div className="border-line min-w-0 border-y">
                <Table>
                  <TableCaption className="sr-only">
                    Variance against baseline
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Work item</TableHead>
                      <TableHead>Baseline start</TableHead>
                      <TableHead>Baseline finish</TableHead>
                      <TableHead>Current start</TableHead>
                      <TableHead>Current finish</TableHead>
                      <TableHead>Start variance</TableHead>
                      <TableHead>Finish variance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {comparison.items.map((item) => (
                      <TableRow key={item.issueId}>
                        <TableCell className="font-mono">
                          {item.identifier}
                        </TableCell>
                        <TableCell>{formatDate(item.baselineStart)}</TableCell>
                        <TableCell>{formatDate(item.baselineFinish)}</TableCell>
                        <TableCell>{formatDate(item.currentStart)}</TableCell>
                        <TableCell>{formatDate(item.currentFinish)}</TableCell>
                        <TableCell className="tabular-nums">
                          {formatVarianceDays(item.startVarianceMinutes)}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatVarianceDays(item.finishVarianceMinutes)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {comparison.items.length === 0 ? (
                <p className="text-fg-muted text-small">
                  This baseline has nothing to compare yet.
                </p>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </section>
  )
}
