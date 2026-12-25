'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type { ProjectOption, RepositoryOption, SharedRuleItem } from '../types'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

type AppliesToPickerProps = {
  rule: SharedRuleItem | null
  projects: readonly ProjectOption[]
  repositories: readonly RepositoryOption[]
  onOpenChange: (open: boolean) => void
  onSaved: (
    ruleId: string,
    projectIds: string[],
    repositoryIds: string[]
  ) => void
}

export function AppliesToPicker({
  rule,
  projects,
  repositories,
  onOpenChange,
  onSaved,
}: AppliesToPickerProps) {
  const router = useRouter()
  const [selectedProjects, setSelectedProjects] = useState<string[]>(
    () => rule?.projectIds ?? []
  )
  const [selectedRepositories, setSelectedRepositories] = useState<string[]>(
    () => rule?.repositoryIds ?? []
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const scope = (ids: readonly string[]) => JSON.stringify([...ids].sort())
  const unsaved = useDraftGuard(
    rule !== null &&
      (scope(selectedProjects) !== scope(rule?.projectIds ?? []) ||
        scope(selectedRepositories) !== scope(rule?.repositoryIds ?? []))
  )

  if (!rule) return null

  const close = () => unsaved.requestLeave(() => onOpenChange(false))

  function toggleId(list: string[], id: string): string[] {
    return list.includes(id)
      ? list.filter((item) => item !== id)
      : [...list, id]
  }

  async function handleSave() {
    if (!rule || saving) return
    setSaving(true)
    setError(null)
    try {
      const response = await fetch(`/api/guidance/${rule.id}/applicability`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          projects: selectedProjects,
          repositories: selectedRepositories,
        }),
      })
      const payload = (await response.json().catch(() => null)) as {
        error?: string
      } | null

      if (!response.ok) {
        setError(payload?.error ?? 'Could not update applicability.')
        return
      }

      onSaved(rule.id, selectedProjects, selectedRepositories)
      unsaved.markClean()
      onOpenChange(false)
      router.refresh()
    } catch {
      setError('Could not update applicability.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent className="sm:max-w-lg">
        {unsaved.prompt}
        <DialogHeader>
          <DialogTitle>Applies to — {rule.title}</DialogTitle>
          <DialogDescription>
            Leave all unchecked to apply this rule across All Projects.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <Callout tone="negative" role="alert" label="Could not save scope">
            {error}
          </Callout>
        ) : null}

        <div className="flex max-h-80 flex-col gap-5 overflow-y-auto pr-1">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-caption text-fg-muted font-medium">
              Projects
            </legend>
            {projects.length === 0 ? (
              <p className="text-caption text-fg-muted">No Projects found.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {projects.map((project) => {
                  const checked = selectedProjects.includes(project.id)
                  return (
                    <label
                      key={project.id}
                      className="hover:bg-hover rounded-control flex cursor-pointer items-center justify-between gap-3 px-2.5 py-1.5"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedProjects((prev) =>
                              toggleId(prev, project.id)
                            )
                          }
                          className="accent-primary size-4 rounded"
                        />
                        <span className="text-small text-fg truncate">
                          {project.name}
                        </span>
                      </span>
                      <span className="text-caption text-fg-muted font-mono">
                        {project.key}
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-caption text-fg-muted font-medium">
              Repositories
            </legend>
            {repositories.length === 0 ? (
              <p className="text-caption text-fg-muted">
                No repositories connected.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {repositories.map((repo) => {
                  const checked = selectedRepositories.includes(repo.id)
                  return (
                    <label
                      key={repo.id}
                      className="hover:bg-hover rounded-control flex cursor-pointer items-center gap-2.5 px-2.5 py-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedRepositories((prev) =>
                            toggleId(prev, repo.id)
                          )
                        }
                        className="accent-primary size-4 rounded"
                      />
                      <span className="text-small text-fg truncate">
                        {repo.name}
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
          </fieldset>
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
