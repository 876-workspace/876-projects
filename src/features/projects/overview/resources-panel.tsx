'use client'

import type { ResourcePin } from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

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
  DialogTrigger,
} from '@/design-system/overlays/dialog'
import { Tabs } from '@base-ui/react/tabs'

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
  const router = useRouter()
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [targetType, setTargetType] = useState<
    'issue' | 'goal' | 'project' | 'plan' | 'software-entity'
  >('issue')
  const [targetId, setTargetId] = useState('')
  const [error, setError] = useState<string | null>(null)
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

  return (
    <section aria-label="Resources" className="flex flex-col gap-2">
      <h2 className="text-fg text-small font-semibold">Resources</h2>
      {ordered.length === 0 ? (
        <p className="text-fg-muted text-small">No resources pinned.</p>
      ) : (
        <ul className="divide-line divide-y">
          {ordered.map((pin, index) => {
            const href = targetHref(pin)
            const external = pin.kind === 'external-link'
            return (
              <li
                key={pin.id}
                className="flex flex-wrap items-center justify-between gap-2 py-1.5"
              >
                <span className="min-w-0">
                  {href ? (
                    external ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-info text-small break-words underline"
                      >
                        {pin.title}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      <Link
                        href={href}
                        className="text-info text-small underline"
                      >
                        {pin.title}
                      </Link>
                    )
                  ) : (
                    <span className="text-small">{pin.title}</span>
                  )}
                  <span className="text-fg-muted text-caption block">
                    {pin.readOnly
                      ? 'Attachment (read-only)'
                      : pin.kind === 'external-link'
                        ? 'External link'
                        : `${pin.target?.type ?? 'Record'}`}
                  </span>
                </span>
                {canEdit && !pin.readOnly ? (
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="max-sm:min-h-11 max-sm:min-w-11"
                      aria-label={`Move ${pin.title} up`}
                      disabled={index === 0 || ordered[index - 1]?.readOnly}
                      onClick={() => void move(index, -1)}
                    >
                      Up
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="max-sm:min-h-11 max-sm:min-w-11"
                      aria-label={`Move ${pin.title} down`}
                      disabled={
                        index === ordered.length - 1 ||
                        ordered[index + 1]?.readOnly
                      }
                      onClick={() => void move(index, 1)}
                    >
                      Down
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="max-sm:min-h-11 max-sm:min-w-11"
                      aria-label={`Remove ${pin.title}`}
                      onClick={() =>
                        void run(() =>
                          projectOverviewClient.removePin(projectId, pin.id)
                        )
                      }
                    >
                      Remove
                    </Button>
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      {canEdit ? (
        <Dialog>
          <DialogTrigger
            render={<Button size="sm" variant="secondary" className="w-fit" />}
          >
            Add resource
          </DialogTrigger>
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
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault()
                    if (
                      await run(() =>
                        projectOverviewClient.pinLink(
                          projectId,
                          url.trim(),
                          title.trim() || undefined
                        )
                      )
                    ) {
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
                  <Button type="submit" size="sm" className="max-sm:min-h-11">
                    Pin link
                  </Button>
                </form>
              </Tabs.Panel>
              <Tabs.Panel value="record">
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault()
                    if (
                      await run(() =>
                        projectOverviewClient.pinRecord(
                          projectId,
                          targetType,
                          targetId.trim()
                        )
                      )
                    )
                      setTargetId('')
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
                  <Button type="submit" size="sm" className="max-sm:min-h-11">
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
    </section>
  )
}
