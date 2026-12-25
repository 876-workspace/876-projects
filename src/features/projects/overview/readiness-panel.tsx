'use client'

import type { Project } from '@876/projects/contracts'
import type { ProjectProgress } from '@876/projects/project-progress'
import { useState } from 'react'

import { readinessChecks } from './overview-model.js'
import { DrilldownDialog } from './progress-panel.js'
import { useProjectMutation } from './use-project-mutation.js'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { InsightTile } from '@/design-system/insights'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'

/**
 * Lists what is left before the Project could be completed. It never
 * completes the Project by itself; "Complete Project anyway" always asks.
 */
export function ReadinessPanel({
  project,
  progress,
  canEdit,
}: {
  project: Project
  progress: ProjectProgress
  canEdit: boolean
}) {
  const mutation = useProjectMutation(project)
  const [confirm, setConfirm] = useState(false)
  const [target, setTarget] = useState<{
    dimension: 'work' | 'runs' | 'verification' | 'documentation'
    bucket: string
    title: string
  } | null>(null)
  const checks = readinessChecks(progress)
  const remaining = checks.filter((check) => check.remaining > 0)
  const done = project.status === 'completed' || project.status === 'canceled'
  return (
    <InsightTile title="Completion readiness" state={{ kind: 'ready' }}>
      <p className="text-fg-muted text-caption">
        {remaining.length === 0
          ? 'Nothing is outstanding. Completing the Project is still your decision.'
          : `${remaining.length} ${remaining.length === 1 ? 'check has' : 'checks have'} remaining items.`}
      </p>
      <ul className="divide-line divide-y">
        {checks.map((check) => (
          <li
            key={check.id}
            className="flex min-h-11 items-center justify-between gap-2 py-1"
          >
            <span
              className={
                check.remaining === 0
                  ? 'text-small text-fg-muted'
                  : 'text-small'
              }
            >
              <span aria-hidden="true">
                {check.remaining === 0 ? '✓ ' : '! '}
              </span>
              {check.label}:{' '}
              {check.remaining === 0
                ? 'none remaining'
                : `${check.remaining} remaining`}
            </span>
            {check.remaining > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                className="max-sm:min-h-11"
                aria-label={`Show ${check.label.toLowerCase()}`}
                onClick={() =>
                  setTarget({
                    dimension: check.dimension,
                    bucket: check.bucket,
                    title: check.label,
                  })
                }
              >
                Show
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {canEdit && !done ? (
        <>
          <Button
            variant="secondary"
            className="w-fit max-sm:min-h-11"
            onClick={() => setConfirm(true)}
          >
            Complete Project anyway
          </Button>
          <Dialog open={confirm} onOpenChange={setConfirm}>
            <DialogContent className="motion-reduce:animate-none motion-reduce:duration-0">
              <DialogHeader>
                <DialogTitle>Complete this Project?</DialogTitle>
                <DialogDescription>
                  {remaining.length > 0
                    ? `${remaining.map((check) => `${check.remaining} ${check.label.toLowerCase()}`).join(', ')} will stay as they are.`
                    : 'No checks are outstanding.'}
                </DialogDescription>
              </DialogHeader>
              {mutation.error || mutation.conflict ? (
                <p role="alert" className="text-bad text-small">
                  {mutation.conflict
                    ? 'This project changed elsewhere. Close this and review it first.'
                    : mutation.error}
                </p>
              ) : null}
              <DialogFooter>
                <Button
                  variant="secondary"
                  className="max-sm:min-h-11"
                  onClick={() => setConfirm(false)}
                >
                  Not yet
                </Button>
                <ActionButton
                  className="max-sm:min-h-11"
                  busy={mutation.pending}
                  onClick={async () => {
                    if (await mutation.save({ status: 'completed' }))
                      setConfirm(false)
                  }}
                >
                  Complete Project
                </ActionButton>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
      <DrilldownDialog
        projectId={project.id}
        target={target}
        onClose={() => setTarget(null)}
      />
    </InsightTile>
  )
}
