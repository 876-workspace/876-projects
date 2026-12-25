'use client'

import type { ResourcePin } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { ExternalLink, LinkIcon } from '@/components/ui/icons'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import {
  CollectionRow,
  CollectionSection,
} from '@/design-system/adaptive/collection-section/collection-section'

import { projectOverviewClient } from './project-client.js'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { Tabs } from '@base-ui/react/tabs'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

function targetHref(pin: ResourcePin): string | null {
  if (pin.url) return pin.url
  if (!pin.target) return null
  const id = encodeURIComponent(pin.target.id)
  if (pin.target.type === 'issue') return `/issues/${id}`
  if (pin.target.type === 'goal') return `/goals/${id}`
  if (pin.target.type === 'plan')
    return pin.subjectType === 'project'
      ? `/projects/${encodeURIComponent(pin.subjectId)}/plans/${id}`
      : null
  if (pin.target.type === 'software-entity')
    return `/projects/${encodeURIComponent(pin.subjectId)}/context`
  return `/projects/${id}`
}

/** Pinned links and records. Attachment entries are read-only. */
export function ResourcesPanel({
  projectId,
  pins,
  canEdit,
}: {
  projectId: string
  pins: readonly ResourcePin[]
  canEdit: boolean
}) {
  const unsaved2 = useUnsavedChanges()
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [targetType, setTargetType] = useState<
    'issue' | 'goal' | 'project' | 'plan' | 'software-entity'
  >('issue')
  const [targetId, setTargetId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [pinning, setPinning] = useState(false)
  const ordered = [...pins].sort((a, b) => a.position - b.position)

  async function run(
    action: () => Promise<{ error: { message: string } | null }>
  ) {
    const result = await action()
    if (result.error) {
      setError(result.error.message)
      return false
    }
    setError(null)
    unsaved2.markClean()
    unsaved.markClean()
    router.refresh()
    return true
  }

  // Reordering swaps neighbouring positions; pins without a spare slot are
  // moved to the neighbour's position and the neighbour to ours.
  async function move(index: number, direction: -1 | 1) {
    const a = ordered[index]
    const b = ordered[index + direction]
    if (!a || !b || a.readOnly || b.readOnly) return
    await run(async () => {
      const first = await projectOverviewClient.movePin(
        projectId,
        a.id,
        b.position
      )
      if (first.error) return first
      return projectOverviewClient.movePin(projectId, b.id, a.position)
    })
  }

  // The rows' menus run these; the pin is named by its position in the list.
  useActionCommands({
    'resource-pins.move-up': (args) => void move(Number(args), -1),
    'resource-pins.move-down': (args) => void move(Number(args), 1),
    'resource-pins.remove': (args) =>
      void run(() => projectOverviewClient.removePin(projectId, String(args))),
  })

  function rowActions(pin: ResourcePin, index: number): PageAction[] {
    if (!canEdit || pin.readOnly) return []
    const move = { kind: 'command', placement: 'overflow' } as const
    return [
      {
        ...move,
        id: 'up',
        label: 'Move up',
        command: 'resource-pins.move-up',
        args: index,
        disabled: index === 0 || ordered[index - 1]?.readOnly,
      },
      {
        ...move,
        id: 'down',
        label: 'Move down',
        command: 'resource-pins.move-down',
        args: index,
        disabled: index === ordered.length - 1 || ordered[index + 1]?.readOnly,
      },
      {
        ...move,
        id: 'remove',
        label: 'Remove',
        tone: 'destructive',
        command: 'resource-pins.remove',
        args: pin.id,
      },
    ]
  }

  function kindLabel(pin: ResourcePin) {
    if (pin.readOnly) return 'Attachment (read-only)'
    if (pin.kind === 'external-link') return 'External link'
    return `${pin.target?.type ?? 'Record'}`
  }

  return (
    <div className="flex flex-col gap-2">
      <CollectionSection
        title="Resources"
        items={ordered}
        emptyTitle="No resources pinned."
        emptyIcon={<LinkIcon aria-hidden="true" />}
        addLabel="Add resource"
        readOnly={!canEdit}
        onAdd={() => setAdding(true)}
        renderRow={(pin, index) => {
          const href = targetHref(pin)
          const external = pin.kind === 'external-link'
          return (
            <CollectionRow
              key={pin.id}
              // An outside link opens in a new tab, so the row is not a route link.
              href={external || !href ? undefined : href}
              icon={external ? <ExternalLink aria-hidden="true" /> : undefined}
              title={
                external && href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-info break-words underline"
                  >
                    {pin.title}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : (
                  pin.title
                )
              }
              subtitle={kindLabel(pin)}
              actions={rowActions(pin, index)}
            />
          )
        }}
      />
      {unsaved.prompt}
      {unsaved2.prompt}
      {canEdit ? (
        <Dialog
          open={adding}
          onOpenChange={(open) => {
            if (open) return setAdding(true)
            // Both tabs keep what was typed, so either one asks.
            unsaved.requestLeave(() =>
              unsaved2.requestLeave(() => setAdding(false))
            )
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add resource</DialogTitle>
              <DialogDescription>
                Pin a link or a Projects record.
              </DialogDescription>
            </DialogHeader>
            {error ? (
              <p role="alert" className="text-bad text-caption">
                {error}
              </p>
            ) : null}
            <Tabs.Root defaultValue="link" className="flex flex-col gap-3">
              <Tabs.List className="border-line flex gap-2 border-b">
                <Tabs.Tab
                  value="link"
                  className="text-small min-h-11 px-2 data-active:font-semibold data-active:underline"
                >
                  Link
                </Tabs.Tab>
                <Tabs.Tab
                  value="record"
                  className="text-small min-h-11 px-2 data-active:font-semibold data-active:underline"
                >
                  Projects record
                </Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="link">
                <form
                  {...unsaved.formProps}
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault()
                    if (pinning) return
                    setPinning(true)
                    const pinned = await run(() =>
                      projectOverviewClient.pinLink(
                        projectId,
                        url.trim(),
                        title.trim() || undefined
                      )
                    )
                    setPinning(false)
                    if (pinned) {
                      setUrl('')
                      setTitle('')
                    }
                  }}
                >
                  <label className="text-caption flex min-w-0 flex-1 flex-col gap-1">
                    Link URL
                    <Input
                      type="url"
                      required
                      value={url}
                      placeholder="https://"
                      onChange={(event) => setUrl(event.target.value)}
                      className="max-sm:min-h-11"
                    />
                  </label>
                  <label className="text-caption flex min-w-0 flex-col gap-1">
                    Title (optional)
                    <Input
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      className="max-sm:min-h-11"
                    />
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    className="max-sm:min-h-11"
                    loading={pinning}
                  >
                    Pin link
                  </Button>
                </form>
              </Tabs.Panel>
              <Tabs.Panel value="record">
                <form
                  {...unsaved2.formProps}
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault()
                    if (pinning) return
                    setPinning(true)
                    const pinned = await run(() =>
                      projectOverviewClient.pinRecord(
                        projectId,
                        targetType,
                        targetId.trim()
                      )
                    )
                    setPinning(false)
                    if (pinned) setTargetId('')
                  }}
                >
                  <label className="text-caption flex flex-col gap-1">
                    Record type
                    <NativeSelect
                      value={targetType}
                      onChange={(event) =>
                        setTargetType(event.target.value as typeof targetType)
                      }
                      className="max-sm:min-h-11"
                    >
                      <option value="issue">Issue</option>
                      <option value="goal">Goal</option>
                      <option value="project">Project</option>
                      <option value="plan">Plan</option>
                      <option value="software-entity">Software entity</option>
                    </NativeSelect>
                  </label>
                  <label className="text-caption flex min-w-0 flex-1 flex-col gap-1">
                    Record ID
                    <Input
                      required
                      value={targetId}
                      onChange={(event) => setTargetId(event.target.value)}
                      className="max-sm:min-h-11"
                    />
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    className="max-sm:min-h-11"
                    loading={pinning}
                  >
                    Pin record
                  </Button>
                </form>
              </Tabs.Panel>
            </Tabs.Root>
          </DialogContent>
        </Dialog>
      ) : null}
      {error ? (
        <p role="alert" className="text-bad text-caption">
          {error}
        </p>
      ) : null}
    </div>
  )
}
