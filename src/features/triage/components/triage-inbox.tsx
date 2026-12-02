'use client'

import { isShortcutSuppressed } from '@/features/projects/shortcuts/registry'
import { useShortcutHandler } from '@/features/projects/shortcuts/shortcuts-host'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { TriageItem } from '@876/projects/teams'
import type { ShippedState } from '@/features/projects/releases/release-helpers'
import { ReleaseShippedPill } from '@/features/projects/releases/release-shipped-pill'
import { request } from '@/lib/client/request'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'
import { Card, CardContent } from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'

type Panel =
  | {
      kind: 'accept'
      assigneeUserId: string
      projectId: string
      cycleId: string
    }
  | { kind: 'decline'; reason: string }
  | { kind: 'duplicate'; canonicalIssueRef: string }
  | { kind: 'snooze'; until: string }

const SHORTCUTS = [
  ['1', 'Accept'],
  ['2', 'Duplicate'],
  ['3', 'Decline'],
  ['H', 'Snooze'],
  ['J / K', 'Next / previous'],
] as const

function ageLabel(enteredAt: number, now: number) {
  const days = Math.floor((now - enteredAt) / 86400)
  if (days >= 1) return `${days}d old`
  const hours = Math.floor((now - enteredAt) / 3600)
  return hours >= 1 ? `${hours}h old` : 'New'
}

function tomorrowLocal() {
  const date = new Date(Date.now() + 86400_000)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

export function TriageInbox({
  teamId,
  teamName,
  initialItems,
  canEdit,
  loadError = null,
  now: nowProp,
  shippedStateByIssueId = {},
}: {
  teamId: string
  teamName: string
  initialItems: TriageItem[]
  canEdit: boolean
  loadError?: string | null
  now?: number
  shippedStateByIssueId?: Record<string, ShippedState>
}) {
  const [fallbackNow] = useState(() => Math.floor(Date.now() / 1000))
  const now = nowProp ?? fallbackNow
  const [items, setItems] = useState(initialItems)
  const [selected, setSelected] = useState(0)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [pending, setPending] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(loadError)
  const [status, setStatus] = useState('')
  const panelRef = useRef<HTMLDivElement>(null)
  const base = `/api/teams/${encodeURIComponent(teamId)}/triage`
  const current = items[selected] ?? null

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    const result = await request<{ items: TriageItem[] }>(base)
    setLoading(false)
    if (result.error || !result.data) {
      setError(result.error?.message ?? 'The triage inbox could not be loaded.')
      return
    }
    setItems(result.data.items)
    setSelected(0)
  }, [base])

  const run = useCallback(
    async (action: string, body: unknown, done: string) => {
      if (!current || pending) return
      setPending(true)
      setError(null)
      const result = await request<unknown>(
        `${base}/${encodeURIComponent(current.issueId)}/${action}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }
      )
      setPending(false)
      if (result.error) {
        setError(result.error.message)
        return
      }
      setItems((previous) =>
        previous.filter((item) => item.issueId !== current.issueId)
      )
      setSelected((index) => Math.max(0, Math.min(index, items.length - 2)))
      setPanel(null)
      setStatus(`${current.identifier} ${done}.`)
    },
    [base, current, items.length, pending]
  )

  const submit = useCallback(
    (next: Panel | null = panel) => {
      if (!next) return
      if (next.kind === 'accept')
        void run(
          'accept',
          {
            ...(next.assigneeUserId.trim()
              ? { assigneeUserId: next.assigneeUserId.trim() }
              : {}),
            ...(next.projectId.trim()
              ? { projectId: next.projectId.trim() }
              : {}),
            ...(next.cycleId.trim() ? { cycleId: next.cycleId.trim() } : {}),
          },
          'accepted'
        )
      else if (next.kind === 'decline') {
        if (!next.reason.trim()) {
          setError('Enter a reason for declining this item.')
          return
        }
        void run('decline', { reason: next.reason.trim() }, 'declined')
      } else if (next.kind === 'duplicate') {
        if (!next.canonicalIssueRef.trim()) {
          setError('Enter the Issue this duplicates.')
          return
        }
        void run(
          'duplicate',
          { canonicalIssueRef: next.canonicalIssueRef.trim() },
          'marked as a duplicate'
        )
      } else {
        const until = Math.floor(new Date(next.until).getTime() / 1000)
        if (!Number.isFinite(until) || until <= Math.floor(Date.now() / 1000)) {
          setError('Choose a future time to snooze until.')
          return
        }
        void run('snooze', { until }, 'snoozed')
      }
    },
    [panel, run]
  )

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isShortcutSuppressed(event)) return
      const key = event.key.toLowerCase()
      if (!canEdit || !current || pending) return
      if (key === '1') {
        event.preventDefault()
        submit({
          kind: 'accept',
          assigneeUserId: '',
          projectId: '',
          cycleId: '',
        })
      } else if (key === '2') {
        event.preventDefault()
        setPanel({ kind: 'duplicate', canonicalIssueRef: '' })
      } else if (key === '3') {
        event.preventDefault()
        setPanel({ kind: 'decline', reason: '' })
      } else if (key === 'h') {
        event.preventDefault()
        setPanel({ kind: 'snooze', until: tomorrowLocal() })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [canEdit, current, pending, submit])

  // J/K/Esc come from the shared shortcut registry, not a local handler.
  useShortcutHandler('move-down', () =>
    setSelected((index) => Math.max(0, Math.min(items.length - 1, index + 1)))
  )
  useShortcutHandler('move-up', () =>
    setSelected((index) => Math.max(0, Math.min(items.length - 1, index - 1)))
  )
  useShortcutHandler('back', () => setPanel(null))

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
      {error ? (
        <Callout tone="negative" role="alert" label="Triage">
          {error}{' '}
          <Button variant="outline" size="sm" onClick={() => void reload()}>
            Try again
          </Button>
        </Callout>
      ) : null}
      <Card>
        <CardContent>
          {loading ? (
            <p
              role="status"
              className="text-fg-muted text-small px-4 py-8 text-center"
            >
              Loading triage items
            </p>
          ) : items.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Nothing to triage</EmptyTitle>
                <EmptyDescription>{`New items from integrations, imports and non-members of ${teamName} appear here, oldest first.`}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ol
              aria-label={`${teamName} triage, oldest first`}
              className="divide-line divide-y"
            >
              {items.map((item, index) => (
                <li key={item.issueId}>
                  <button
                    type="button"
                    aria-current={index === selected ? 'true' : undefined}
                    onClick={() => setSelected(index)}
                    className={`focus-visible:outline-info flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 ${index === selected ? 'bg-hover' : ''}`}
                  >
                    <span className="text-fg-muted text-caption shrink-0">
                      {item.identifier}
                    </span>
                    <span className="text-fg text-small min-w-0 flex-1 truncate">
                      {item.title}
                    </span>
                    {shippedStateByIssueId[item.issueId] ? (
                      <ReleaseShippedPill
                        state={shippedStateByIssueId[item.issueId]}
                        surface="issue"
                      />
                    ) : null}
                    <span className="text-fg-muted text-caption shrink-0">
                      {item.source} · {ageLabel(item.enteredAt, now)}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {current && canEdit ? (
        <Card>
          <CardContent>
            <div className="flex flex-col gap-3 p-4">
              <p className="text-fg text-small font-medium">
                {current.identifier} {current.title}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={pending}
                  aria-keyshortcuts="1"
                  onClick={() =>
                    setPanel({
                      kind: 'accept',
                      assigneeUserId: '',
                      projectId: '',
                      cycleId: '',
                    })
                  }
                >
                  Accept (1)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  aria-keyshortcuts="2"
                  onClick={() =>
                    setPanel({ kind: 'duplicate', canonicalIssueRef: '' })
                  }
                >
                  Duplicate (2)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  aria-keyshortcuts="3"
                  onClick={() => setPanel({ kind: 'decline', reason: '' })}
                >
                  Decline (3)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  aria-keyshortcuts="h"
                  onClick={() =>
                    setPanel({ kind: 'snooze', until: tomorrowLocal() })
                  }
                >
                  Snooze (H)
                </Button>
              </div>
              {panel ? (
                <div
                  ref={panelRef}
                  role="group"
                  aria-label={`${panel.kind} details`}
                  className="flex flex-col gap-2"
                >
                  {panel.kind === 'accept' ? (
                    <>
                      <label className="text-caption flex flex-col gap-1">
                        Assignee user ID (optional)
                        <Input
                          value={panel.assigneeUserId}
                          onChange={(event) =>
                            setPanel({
                              ...panel,
                              assigneeUserId: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label className="text-caption flex flex-col gap-1">
                        Project ID (optional)
                        <Input
                          value={panel.projectId}
                          onChange={(event) =>
                            setPanel({
                              ...panel,
                              projectId: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label className="text-caption flex flex-col gap-1">
                        Cycle ID (optional)
                        <Input
                          value={panel.cycleId}
                          onChange={(event) =>
                            setPanel({ ...panel, cycleId: event.target.value })
                          }
                        />
                      </label>
                    </>
                  ) : null}
                  {panel.kind === 'decline' ? (
                    <label className="text-caption flex flex-col gap-1">
                      Reason (required, posted as a comment)
                      <Textarea
                        autoFocus
                        required
                        value={panel.reason}
                        onChange={(event) =>
                          setPanel({ ...panel, reason: event.target.value })
                        }
                      />
                    </label>
                  ) : null}
                  {panel.kind === 'duplicate' ? (
                    <label className="text-caption flex flex-col gap-1">
                      Duplicate of (Issue identifier)
                      <Input
                        autoFocus
                        value={panel.canonicalIssueRef}
                        onChange={(event) =>
                          setPanel({
                            ...panel,
                            canonicalIssueRef: event.target.value,
                          })
                        }
                      />
                    </label>
                  ) : null}
                  {panel.kind === 'snooze' ? (
                    <label className="text-caption flex flex-col gap-1">
                      Snooze until
                      <Input
                        autoFocus
                        type="datetime-local"
                        value={panel.until}
                        onChange={(event) =>
                          setPanel({ ...panel, until: event.target.value })
                        }
                      />
                    </label>
                  ) : null}
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={pending}
                      onClick={() => submit()}
                    >
                      Confirm {panel.kind}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setPanel(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}
      {current && !canEdit ? (
        <Callout tone="info" role="status" label="Read only">
          You can view this inbox but cannot triage items.
        </Callout>
      ) : null}

      <p className="text-fg-muted text-caption">
        Keyboard:{' '}
        {SHORTCUTS.map(([key, label]) => (
          <span key={key} className="mr-3">
            <kbd className="border-line rounded border px-1">{key}</kbd> {label}
          </span>
        ))}
      </p>
    </div>
  )
}
