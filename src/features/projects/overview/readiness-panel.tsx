'use client'

import type { Project } from '@876/projects/contracts'
import type { ProjectProgress } from '@876/projects/project-progress'
import { useState } from 'react'

import {
  ProjectsDialog,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogFooter,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

import { readinessChecks } from './overview-model.js'
import { DrilldownDialog } from './progress-panel.js'
import { useProjectMutation } from './use-project-mutation.js'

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
    <section aria-label="Completion readiness" className="flex flex-col gap-2">
      <h2 className="text-fg text-small font-semibold">Completion readiness</h2>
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
            <span className="text-small">
              <span aria-hidden="true">
                {check.remaining === 0 ? '✓ ' : '! '}
              </span>
              {check.label}:{' '}
              {check.remaining === 0
                ? 'none remaining'
                : `${check.remaining} remaining`}
            </span>
            {check.remaining > 0 ? (
              <ProjectsButton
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
              </ProjectsButton>
            ) : null}
          </li>
        ))}
      </ul>
      {canEdit && !done ? (
        <>
          <ProjectsButton
            variant="secondary"
            className="w-fit max-sm:min-h-11"
            onClick={() => setConfirm(true)}
          >
            Complete Project anyway
          </ProjectsButton>
          <ProjectsDialog open={confirm} onOpenChange={setConfirm}>
            <ProjectsDialogContent className="motion-reduce:animate-none motion-reduce:duration-0">
              <ProjectsDialogHeader>
                <ProjectsDialogTitle>
                  Complete this Project?
                </ProjectsDialogTitle>
                <ProjectsDialogDescription>
                  {remaining.length > 0
                    ? `${remaining.map((check) => `${check.remaining} ${check.label.toLowerCase()}`).join(', ')} will stay as they are.`
                    : 'No checks are outstanding.'}
                </ProjectsDialogDescription>
              </ProjectsDialogHeader>
              {mutation.error || mutation.conflict ? (
                <p role="alert" className="text-bad text-small">
                  {mutation.conflict
                    ? 'This project changed elsewhere. Close this and review it first.'
                    : mutation.error}
                </p>
              ) : null}
              <ProjectsDialogFooter>
                <ProjectsButton
                  variant="secondary"
                  className="max-sm:min-h-11"
                  onClick={() => setConfirm(false)}
                >
                  Not yet
                </ProjectsButton>
                <ProjectsButton
                  className="max-sm:min-h-11"
                  disabled={mutation.pending}
                  onClick={async () => {
                    if (await mutation.save({ status: 'completed' }))
                      setConfirm(false)
                  }}
                >
                  Complete Project
                </ProjectsButton>
              </ProjectsDialogFooter>
            </ProjectsDialogContent>
          </ProjectsDialog>
        </>
      ) : null}
      <DrilldownDialog
        projectId={project.id}
        target={target}
        onClose={() => setTarget(null)}
      />
    </section>
  )
}
