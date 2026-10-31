'use client'

import type { Project } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { toast } from '@/components/ui/components/sonner'
import {
  announceIssueAction,
  announceIssueFailure,
} from '@/features/projects/components/issue-property-mutation'

import { projectOverviewClient, type ProjectPatch } from './project-client.js'

export const PROJECT_REVISION_CONFLICT = 'projects/project-revision-conflict'

export type ProjectConflict = {
  /** The edit the user attempted, kept so it can be retried. */
  patch: ProjectPatch
}

/**
 * Sends Project property edits with `expectedRevision`. On a 409 the user's
 * draft is kept (the patch is held in `conflict`), the page refreshes to the
 * current server values, and the caller may retry against the new revision.
 */
export function useProjectMutation(project: Pick<Project, 'id' | 'revision'>) {
  const router = useRouter()
  const latest = useRef(project.revision)
  const [pending, setPending] = useState(false)
  const [conflict, setConflict] = useState<ProjectConflict | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Bumped on discard so uncontrolled-looking pickers resync to the server.
  const [generation, setGeneration] = useState(0)
  if (project.revision > latest.current) latest.current = project.revision

  async function save(patch: ProjectPatch): Promise<boolean> {
    if (pending) return false
    setPending(true)
    setError(null)
    const result = await projectOverviewClient.patch(project.id, {
      ...patch,
      expectedRevision: latest.current,
    })
    setPending(false)
    if (result.error || !result.data) {
      if (result.error?.code === PROJECT_REVISION_CONFLICT) {
        setConflict({ patch })
        const message =
          'This project changed elsewhere. Your edit was not saved; review what changed.'
        toast.error(message)
        announceIssueFailure(message)
        router.refresh()
        return false
      }
      const message = result.error?.message ?? 'The project was not updated.'
      setError(message)
      toast.error(message)
      announceIssueFailure(message)
      return false
    }
    latest.current = Math.max(latest.current, result.data.revision)
    setConflict(null)
    announceIssueAction('Project updated')
    router.refresh()
    return true
  }

  return {
    save,
    pending,
    error,
    conflict,
    generation,
    dismissConflict: () => {
      setConflict(null)
      setGeneration((value) => value + 1)
    },
  }
}
