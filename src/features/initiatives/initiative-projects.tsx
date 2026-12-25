'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { InitiativeProject } from '@876/projects/contracts'

import { Folder } from '@/components/ui/icons'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { CollectionEditor } from '@/design-system/adaptive/collection-section/collection-editor'
import {
  CollectionRow,
  CollectionSection,
} from '@/design-system/adaptive/collection-section/collection-section'
import { Badge } from '@/design-system/primitives/badge'
import {
  projectHealthTone,
  projectStatusTone,
} from '@/features/projects/status-tones'
import {
  formatProjectHealth,
  formatProjectStatus,
} from '@/features/projects/status-badges'
import { formatDate } from '@/features/projects/format-date'
import { request } from '@/lib/client/request'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Input } from '@/design-system/forms/input'
import { RecordSelect } from '@/features/pickers/record-select'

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
  const [attaching, setAttaching] = useState(false)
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

  async function attach() {
    // The editor keeps what was chosen and shows why it was not attached.
    if (!attachId) throw new Error('Choose a Project.')
    const result = await request(base, {
      method: 'POST',
      body: JSON.stringify({ projectId: attachId }),
    })
    if (result.error) throw new Error(result.error.message)
    setAttachId('')
    router.refresh()
  }

  function move(index: number, delta: -1 | 1) {
    const ids = links.map((link) => link.projectId)
    const target = index + delta
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
    void run(`${base}/order`, 'PUT', { projectIds: ids })
  }

  useActionCommands({
    'initiative-projects.move-up': (args) => move(Number(args), -1),
    'initiative-projects.move-down': (args) => move(Number(args), 1),
    'initiative-projects.detach': (args) =>
      void run(`${base}/${encodeURIComponent(String(args))}`, 'DELETE'),
  })

  function rowActions(link: InitiativeProject, index: number): PageAction[] {
    if (!canEdit) return []
    const row = { kind: 'command', placement: 'overflow' } as const
    return [
      {
        ...row,
        id: 'up',
        label: 'Move up',
        command: 'initiative-projects.move-up',
        args: index,
        disabled: pending || index === 0,
      },
      {
        ...row,
        id: 'down',
        label: 'Move down',
        command: 'initiative-projects.move-down',
        args: index,
        disabled: pending || index === links.length - 1,
      },
      {
        ...row,
        id: 'detach',
        label: 'Detach',
        tone: 'destructive',
        command: 'initiative-projects.detach',
        args: link.projectId,
        disabled: pending,
      },
    ]
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <Callout tone="negative" role="alert" label="Projects not changed">
          {error}
        </Callout>
      ) : null}
      <CollectionSection
        title="Projects"
        items={links}
        emptyTitle="No Projects are attached yet."
        emptyIcon={<Folder aria-hidden="true" />}
        addLabel="Attach a Project"
        readOnly={!canEdit}
        onAdd={() => setAttaching(true)}
        renderRow={(link, index) => (
          <CollectionRow
            key={link.id}
            href={`/projects/${link.projectId}`}
            title={link.project.name}
            subtitle={
              link.project.targetDate
                ? `${link.project.key} · Target ${formatDate(link.project.targetDate)}`
                : link.project.key
            }
            badge={
              <>
                <Badge tone={projectStatusTone(link.project.status as never)}>
                  {formatProjectStatus(link.project.status as never)}
                </Badge>
                <Badge tone={projectHealthTone(link.project.health as never)}>
                  {formatProjectHealth(link.project.health as never)}
                </Badge>
              </>
            }
            actions={rowActions(link, index)}
          />
        )}
      />
      {canEdit ? (
        <div className="flex flex-col gap-3">
          <CollectionEditor
            id={`initiative-projects.attach.${initiativeId}`}
            open={attaching}
            onOpenChange={setAttaching}
            title="Attach a Project"
            onSave={attach}
          >
            <RecordSelect
              kind="project"
              aria-label="Attach a Project"
              value={attachId}
              onValueChange={(next) => setAttachId(next)}
              options={attachable.map((item) => ({
                value: item.value,
                name: item.label,
              }))}
              placeholder="Choose a Project"
              offers={(id) => !links.some((link) => link.projectId === id)}
            />
          </CollectionEditor>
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
              <Input
                id="new-project-name"
                aria-label="New Project name"
                value={newName}
                maxLength={200}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            <ActionButton
              type="submit"
              busy={pending}
              disabled={!newName.trim()}
              className="min-h-11"
            >
              Create Project
            </ActionButton>
          </form>
        </div>
      ) : null}
    </div>
  )
}
