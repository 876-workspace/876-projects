'use client'

import type { Cycle } from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { RefreshCw } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'
import { cyclesClient } from '@/lib/client/cycles'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/design-system/overlays/alert-dialog'
import { Card, CardContent } from '@/design-system/data/card'

export function CycleHeader({
  cycle,
  projectName,
  canEdit,
}: {
  cycle: Cycle
  projectName: string | null
  canEdit: boolean
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function removeCycle() {
    if (pending) return
    setPending(true)
    setDeleteError(null)
    try {
      const result = await cyclesClient.delete(cycle.id)
      if (result.error) {
        setDeleteError(result.error.message)
        return
      }
      setDeleteOpen(false)
      router.replace('/cycles')
      router.refresh()
    } catch {
      setDeleteError('Could not reach 876 Projects. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="violet" variant="solid" size="xl">
            <RefreshCw aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <Link href="/cycles" className="hover:text-fg">
            Cycles
          </Link>
        }
        title={cycle.name}
        status={
          <Badge
            tone={
              cycle.status === 'completed'
                ? 'positive'
                : cycle.status === 'active'
                  ? 'info'
                  : 'neutral'
            }
          >
            <span className="capitalize">{cycle.status}</span>
          </Badge>
        }
        description={cycle.focus ?? undefined}
        facts={[
          projectName,
          `${formatDate(cycle.startsAt)} → ${formatDate(cycle.endsAt)}`,
          `${cycle.progress.completed}/${cycle.progress.total}`,
        ]}
        actions={
          canEdit ? (
            <>
              <Button
                variant="secondary"
                onClick={() =>
                  router.push(`/cycles/${encodeURIComponent(cycle.id)}/edit`)
                }
              >
                Edit
              </Button>
              <AlertDialog
                open={deleteOpen}
                onOpenChange={(open) => {
                  if (pending) return
                  setDeleteError(null)
                  setDeleteOpen(open)
                }}
              >
                <AlertDialogTrigger
                  render={<Button type="button" variant="destructive" />}
                >
                  Delete
                </AlertDialogTrigger>
                <AlertDialogContent size="sm">
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {cycle.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Move or unassign all Issues before deleting this cycle.
                      Deleting a cycle does not delete any Issues.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  {deleteError ? (
                    <p role="alert" className="text-bad-fg">
                      {deleteError}
                    </p>
                  ) : null}
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={pending}>
                      Cancel
                    </AlertDialogCancel>
                    <AlertDialogAction
                      type="button"
                      variant="destructive"
                      disabled={pending}
                      onClick={() => void removeCycle()}
                    >
                      {pending ? 'Deleting…' : 'Delete cycle'}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          ) : undefined
        }
      />
      <Card>
        <CardContent>
          <dl className="text-small grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-fg-muted text-caption">Focus</dt>
              <dd className="text-fg">{cycle.focus ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-fg-muted text-caption">Project</dt>
              <dd>{projectName ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-fg-muted text-caption">Dates</dt>
              <dd>
                {formatDate(cycle.startsAt)} → {formatDate(cycle.endsAt)}
              </dd>
            </div>
            <div>
              <dt className="text-fg-muted text-caption">Progress</dt>
              <dd>
                {cycle.progress.completed}/{cycle.progress.total} ·{' '}
                {cycle.progress.completedEstimatePoints}/
                {cycle.progress.estimatePoints} points
              </dd>
            </div>
            <div>
              <dt className="text-fg-muted text-caption">Throughput</dt>
              <dd>{cycle.throughput.completedInWindow} completed in window</dd>
            </div>
          </dl>
          {cycle.description ? (
            <div className="text-fg-muted text-small mt-4">
              {cycle.description}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
