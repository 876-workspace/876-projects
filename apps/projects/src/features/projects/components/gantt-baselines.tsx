'use client'

import type { Baseline, BaselineComparison } from '@876/projects/contracts'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { formatDate } from '@876/projects-ui/format-date'
import { baselinesClient } from '@/lib/client'
import { ProjectsTable } from '@/design-system/data/projects-table'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
      <ProjectsCard>
        <ProjectsSectionHeading title="Baselines" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {canEdit ? (
            <form onSubmit={capture} className="flex items-center gap-2">
              <label className="sr-only" htmlFor="baseline-name">
                Baseline name
              </label>
              <ProjectsInput
                id="baseline-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Baseline name"
                maxLength={100}
                className="w-48"
              />
              <ProjectsButton
                type="submit"
                variant="secondary"
                disabled={capturing}
              >
                Capture baseline
              </ProjectsButton>
            </form>
          ) : null}
        </div>

        {error ? (
          <ProjectsNotice
            title="The baseline change was not saved"
            description={error.message}
          />
        ) : null}

        {baselines.length === 0 ? (
          <p className="text-fg-muted mt-3 text-[12.5px]">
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
                  <p className="text-fg truncate text-[12.5px] font-medium">
                    {baseline.name}
                  </p>
                  <p className="text-fg-muted text-[11.5px]">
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
                    className="focus-visible:outline-info rounded-sm text-[12.5px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Compare {baseline.name}
                  </Link>
                  {canEdit ? (
                    <ProjectsButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={deletingId === baseline.id}
                      aria-label={`Delete ${baseline.name}`}
                      onClick={() => remove(baseline.id)}
                    >
                      Delete
                    </ProjectsButton>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}

        {comparison ? (
          <div className="mt-4 flex min-w-0 flex-col gap-2">
            <h3 className="text-fg text-[13px] font-medium">
              Variance against baseline
            </h3>
            <div className="border-line min-w-0 overflow-x-auto border-y">
              <ProjectsTable
                caption="Variance against baseline"
                columns={[
                  { key: 'item', header: 'Work item' },
                  { key: 'baseline-start', header: 'Baseline start' },
                  { key: 'baseline-finish', header: 'Baseline finish' },
                  { key: 'current-start', header: 'Current start' },
                  { key: 'current-finish', header: 'Current finish' },
                  { key: 'start-variance', header: 'Start variance' },
                  { key: 'finish-variance', header: 'Finish variance' },
                ]}
              >
                {comparison.items.map((item) => (
                  <tr key={item.issueId}>
                    <td className="font-mono">{item.identifier}</td>
                    <td>{formatDate(item.baselineStart)}</td>
                    <td>{formatDate(item.baselineFinish)}</td>
                    <td>{formatDate(item.currentStart)}</td>
                    <td>{formatDate(item.currentFinish)}</td>
                    <td className="tabular-nums">
                      {formatVarianceDays(item.startVarianceMinutes)}
                    </td>
                    <td className="tabular-nums">
                      {formatVarianceDays(item.finishVarianceMinutes)}
                    </td>
                  </tr>
                ))}
              </ProjectsTable>
            </div>
            {comparison.items.length === 0 ? (
              <p className="text-fg-muted text-[12.5px]">
                This baseline has nothing to compare yet.
              </p>
            ) : null}
          </div>
        ) : null}
      </ProjectsCard>
    </section>
  )
}
