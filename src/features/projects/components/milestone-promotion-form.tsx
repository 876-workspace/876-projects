'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import {
  promotionPlanInputSchema,
  type PromotionPreview,
  type PromotionReceipt,
} from '@876/projects/contracts'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { request } from '@/lib/client/request'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const dateField = (value: number | null) =>
  value === null ? '' : new Date(value * 1000).toISOString().slice(0, 10)
const dateValue = (value: string) =>
  value ? Math.floor(Date.parse(`${value}T00:00:00Z`) / 1000) : null

export function MilestonePromotionForm({
  preview,
}: {
  preview: PromotionPreview
}) {
  const unsaved = useUnsavedChanges()
  const [name, setName] = useState(preview.sourceGoal.name.slice(0, 120))
  const [projectKey, setProjectKey] = useState('')
  const [description, setDescription] = useState(preview.description ?? '')
  const [start, setStart] = useState(dateField(preview.startDate))
  const [target, setTarget] = useState(dateField(preview.targetDate))
  const [issues, setIssues] = useState<string[]>([])
  const [initiatives, setInitiatives] = useState(
    preview.initiatives.map((item) => item.id)
  )
  const [approved, setApproved] = useState(false)
  const [receipt, setReceipt] = useState(preview.receipt)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  const path = `/api/goals/${encodeURIComponent(preview.sourceGoal.id)}/promotion`

  async function submit(retry: boolean) {
    if (busy.current || (!retry && !approved)) return
    const input = promotionPlanInputSchema.safeParse({
      snapshot: preview.snapshot,
      name,
      key: projectKey.trim().toUpperCase(),
      description: description.trim() || null,
      startDate: dateValue(start),
      targetDate: dateValue(target),
      selectedIssueIds: issues,
      initiativeIds: initiatives,
    })
    if (!retry && !input.success) {
      setError('Review the project name, unique key and date range.')
      return
    }
    busy.current = true
    setSaving(true)
    setError('')
    try {
      const result = await request<PromotionReceipt>(
        path,
        retry
          ? { method: 'PATCH' }
          : {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(input.success ? input.data : null),
            }
      )
      if (!result.data)
        setError(
          result.error?.message ?? 'The promotion could not be completed.'
        )
      else {
        unsaved.markClean()
        setReceipt(result.data)
      }
    } catch {
      setError(
        'The promotion could not be completed. You can check the existing promotion before retrying.'
      )
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  if (receipt) {
    const remaining = receipt.issues.filter((item) => item.status !== 'moved')
    return (
      <section
        className="max-w-3xl space-y-3"
        aria-label="Milestone promotion results"
      >
        <h2 className="text-heading">Project created</h2>
        <p>
          <Link
            className="underline"
            href={`/projects/${encodeURIComponent(receipt.project.id)}`}
          >
            {receipt.project.name}
          </Link>{' '}
          keeps a link back to the original milestone.
        </p>
        <p>
          {receipt.issues.length - remaining.length} moved · {remaining.length}{' '}
          pending or blocked
        </p>
        <ul className="divide-line divide-y">
          {receipt.issues.map((item) => (
            <li key={item.id} className="py-2">
              <Link
                className="underline"
                href={`/issues/${encodeURIComponent(item.id)}`}
              >
                {item.originalIdentifier}
              </Link>
              {item.currentIdentifier &&
              item.currentIdentifier !== item.originalIdentifier
                ? ` → ${item.currentIdentifier}`
                : ''}
              {' · '}
              {item.status}
              {item.note ? `: ${item.note}` : ''}
            </li>
          ))}
        </ul>
        {remaining.length ? (
          <ActionButton
            type="button"
            variant="outline"
            busy={saving}
            onClick={() => submit(true)}
          >
            Retry pending moves
          </ActionButton>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
      </section>
    )
  }

  return (
    <form
      {...unsaved.formProps}
      className="max-w-3xl space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        void submit(false)
      }}
    >
      {unsaved.prompt}
      <p>
        The original milestone stays in{' '}
        <strong>{preview.sourceProject.name}</strong>. The new Project keeps the
        same visibility ({preview.visibility}). Lead Team:{' '}
        {preview.team?.name ?? 'None'}.
      </p>
      <fieldset disabled={saving} className="grid gap-3">
        <legend className="font-medium">Project details</legend>
        <label className="grid gap-1">
          Project name
          <Input
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setApproved(false)
            }}
            required
            maxLength={120}
          />
        </label>
        <label className="grid max-w-48 gap-1">
          Unique project key
          <Input
            value={projectKey}
            onChange={(event) => {
              setProjectKey(event.target.value)
              setApproved(false)
            }}
            required
            pattern="[A-Za-z0-9]{2,10}"
            maxLength={10}
          />
        </label>
        <label className="grid gap-1">
          Summary
          <Textarea
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              setApproved(false)
            }}
            maxLength={280}
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-1">
            Start date
            <Input
              type="date"
              value={start}
              onChange={(event) => {
                setStart(event.target.value)
                setApproved(false)
              }}
            />
          </label>
          <label className="grid gap-1">
            Target date
            <Input
              type="date"
              value={target}
              onChange={(event) => {
                setTarget(event.target.value)
                setApproved(false)
              }}
            />
          </label>
        </div>
      </fieldset>
      {preview.initiatives.length ? (
        <fieldset disabled={saving} className="grid gap-2">
          <legend className="font-medium">Initiative links to keep</legend>
          {preview.initiatives.map((item) => (
            <label key={item.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={initiatives.includes(item.id)}
                onChange={(event) => {
                  const on = event.target.checked
                  setInitiatives((current) =>
                    on
                      ? [...current, item.id]
                      : current.filter((id) => id !== item.id)
                  )
                  setApproved(false)
                }}
              />
              {item.name}
            </label>
          ))}
        </fieldset>
      ) : null}
      <fieldset disabled={saving} className="grid gap-2">
        <legend className="font-medium">Select Issues to move</legend>
        <p className="text-small text-fg-muted">
          Nothing is selected automatically. Eligible moves keep workflow state,
          history and relationships; the Issue no longer belongs to this
          original milestone. No Team or hierarchy is silently remapped.
        </p>
        {preview.issues.map((item) => (
          <label key={item.id} className="flex items-start gap-2">
            <input
              type="checkbox"
              disabled={Boolean(item.reason)}
              checked={issues.includes(item.id)}
              onChange={(event) => {
                const on = event.target.checked
                setIssues((current) =>
                  on
                    ? [...current, item.id]
                    : current.filter((id) => id !== item.id)
                )
                setApproved(false)
              }}
            />
            <span>
              <strong>{item.identifier}</strong> {item.title} · {item.status}
              {item.related ? ' · Existing links stay attached' : ''}
              {item.reason ? (
                <span className="text-fg-muted text-small block">
                  {item.reason}
                </span>
              ) : null}
            </span>
          </label>
        ))}
        {preview.issues.length === 0 ? (
          <p>No linked Issues are available to move.</p>
        ) : null}
        {preview.hasMore ? (
          <p>
            Showing up to 50 reviewed Issues. Other work stays in the original
            Project.
          </p>
        ) : null}
      </fieldset>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={approved}
          disabled={saving}
          onChange={(event) => setApproved(event.target.checked)}
        />
        I reviewed the new Project and the {issues.length} selected moves.
      </label>
      {error ? <p role="alert">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton type="submit" busy={saving} disabled={!approved}>
          Confirm create Project
        </ActionButton>
        <Link
          href={`/goals/${encodeURIComponent(preview.sourceGoal.id)}`}
          className="underline"
        >
          Cancel
        </Link>
      </div>
    </form>
  )
}
