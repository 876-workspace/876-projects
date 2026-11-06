'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { InitiativeProject } from '@876/projects/contracts'

import { StatusChip } from '@/design-system/data/status-dot'
import {
  projectHealthTone,
  projectStatusTone,
} from '@/design-system/data/status-tones'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import {
  formatProjectHealth,
  formatProjectStatus,
} from '@/features/projects/status-badges'
import { formatDate } from '@/features/projects/format-date'
import { request } from '@/lib/client/request'

type Option = { value: string; label: string }

export function InitiativeProjects({
  initiativeId,
  links,
  attachable,
  canEdit,
}: {
  initiativeId: string
  links: readonly InitiativeProject[]
  attachable: readonly Option[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [attachId, setAttachId] = useState('')
  const [newName, setNewName] = useState('')
  const base = `/api/initiatives/${encodeURIComponent(initiativeId)}/projects`

  async function run(url: string, method: string, body?: unknown) {
    if (pending) return false
    setPending(true)
    setError(null)
    const result = await request(url, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    setPending(false)
    if (result.error) {
      setError(result.error.message)
      return false
    }
    router.refresh()
    return true
  }

  function move(index: number, delta: -1 | 1) {
    const ids = links.map((link) => link.projectId)
    const target = index + delta
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
    void run(`${base}/order`, 'PUT', { projectIds: ids })
  }

  return (
    <section aria-label="Projects" className="flex flex-col gap-3">
      <h2 className="text-fg text-small font-semibold">Projects</h2>
      {error ? (
        <ProjectsNotice title="Projects not changed" description={error} />
      ) : null}
      {links.length === 0 ? (
        <p className="text-fg-muted text-small">
          No Projects are attached yet.
        </p>
      ) : (
        <ol className="divide-line divide-y">
          {links.map((link, index) => (
            <li
              key={link.id}
              className="flex flex-wrap items-center gap-3 py-2"
            >
              <span className="min-w-0 flex-1">
                <Link
                  href={`/projects/${link.projectId}`}
                  className="text-fg text-small font-medium hover:underline"
                >
                  {link.project.name}
                </Link>
                <span className="text-fg-muted text-caption block">
                  {link.project.key}
                  {link.project.targetDate
                    ? ` · Target ${formatDate(link.project.targetDate)}`
                    : ''}
                </span>
              </span>
              <StatusChip
                tone={projectStatusTone(link.project.status as never)}
              >
                {formatProjectStatus(link.project.status as never)}
              </StatusChip>
              <StatusChip
                tone={projectHealthTone(link.project.health as never)}
              >
                {formatProjectHealth(link.project.health as never)}
              </StatusChip>
              {canEdit ? (
                <span className="flex gap-1">
                  <ProjectsButton
                    type="button"
                    variant="secondary"
                    aria-label={`Move ${link.project.name} up`}
                    disabled={pending || index === 0}
                    onClick={() => move(index, -1)}
                    className="min-h-11 min-w-11"
                  >
                    Up
                  </ProjectsButton>
                  <ProjectsButton
                    type="button"
                    variant="secondary"
                    aria-label={`Move ${link.project.name} down`}
                    disabled={pending || index === links.length - 1}
                    onClick={() => move(index, 1)}
                    className="min-h-11 min-w-11"
                  >
                    Down
                  </ProjectsButton>
                  <ProjectsButton
                    type="button"
                    variant="secondary"
                    aria-label={`Detach ${link.project.name}`}
                    disabled={pending}
                    onClick={() =>
                      void run(
                        `${base}/${encodeURIComponent(link.projectId)}`,
                        'DELETE'
                      )
                    }
                    className="min-h-11"
                  >
                    Detach
                  </ProjectsButton>
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {canEdit ? (
        <div className="flex flex-col gap-3">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (event) => {
              event.preventDefault()
              if (
                attachId &&
                (await run(base, 'POST', { projectId: attachId }))
              )
                setAttachId('')
            }}
          >
            <label
              htmlFor="attach-project-select"
              className="flex flex-col gap-1"
            >
              <span className="text-fg-muted text-caption">
                Attach a Project
              </span>
              <ProjectsNativeSelect
                id="attach-project-select"
                aria-label="Attach a Project"
                value={attachId}
                onChange={(e) => setAttachId(e.target.value)}
              >
                <option value="">Choose a Project</option>
                {attachable.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </ProjectsNativeSelect>
            </label>
            <ProjectsButton
              type="submit"
              disabled={pending || !attachId}
              className="min-h-11"
            >
              Attach
            </ProjectsButton>
          </form>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (event) => {
              event.preventDefault()
              if (
                newName.trim() &&
                (await run(`${base}/new`, 'POST', { name: newName.trim() }))
              )
                setNewName('')
            }}
          >
            <label htmlFor="new-project-name" className="flex flex-col gap-1">
              <span className="text-fg-muted text-caption">
                New Project name
              </span>
              <ProjectsInput
                id="new-project-name"
                aria-label="New Project name"
                value={newName}
                maxLength={200}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            <ProjectsButton
              type="submit"
              disabled={pending || !newName.trim()}
              className="min-h-11"
            >
              Create Project
            </ProjectsButton>
          </form>
        </div>
      ) : null}
    </section>
  )
}
