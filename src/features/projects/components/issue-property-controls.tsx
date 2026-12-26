'use client'

import type { Issue, IssuePriority, Label } from '@876/projects/contracts'
import { useRef, useState } from 'react'

import { XMarkIcon } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'
import { formatIssuePriority } from '@/features/projects/priority-badges'
import { labelsClient } from '@/lib/client'

import { RecordSelect } from '@/features/pickers/record-select'
import { toggleLabelSelection } from '../label-groups.js'
import { LabelGroupPicker } from './label-group-picker.js'

import { useIssuePropertyMutation } from './issue-property-mutation.js'
import { NativeSelect } from '@/design-system/forms/native-select'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import { Input } from '@/design-system/forms/input'
import { Spinner } from '@/components/ui/components/spinner'

const READ_ONLY_TITLE = "You don't have permission to edit issues"
const PRIORITIES: readonly IssuePriority[] = [
  'none',
  'low',
  'medium',
  'high',
  'urgent',
]

type ControlProps = {
  issueRef: string
  revision: number
  canEdit: boolean
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function AssigneeValue({
  assigneeUserId,
  userLabels,
}: {
  assigneeUserId: string | null
  userLabels: Readonly<Record<string, string>>
}) {
  if (!assigneeUserId)
    return <span className="text-fg-muted">Not assigned</span>

  const name = userLabels[assigneeUserId] ?? 'Unknown member'
  return (
    <span className="flex min-w-0 items-center justify-end gap-2">
      <span
        aria-hidden="true"
        className="bg-filled text-fg-muted inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold"
      >
        {initials(name)}
      </span>
      <span className="min-w-0 truncate" title={name}>
        {name}
      </span>
    </span>
  )
}

function LabelValues({ labels }: { labels: Issue['labels'] }) {
  if (!labels.length) return <>—</>
  return (
    <span className="flex flex-wrap justify-end gap-x-2 gap-y-0.5">
      {labels.map((label) => (
        <span
          key={label.id}
          className="text-fg-muted text-caption inline-flex items-center gap-1"
        >
          <span
            aria-hidden="true"
            className="size-1 shrink-0 rounded-full"
            style={label.color ? { backgroundColor: label.color } : undefined}
          />
          {label.name}
        </span>
      ))}
    </span>
  )
}

function DueDateValue({
  dueDate,
  stateCategory,
}: {
  dueDate: number | null
  stateCategory?: string
}) {
  const currentUtcDay = new Date().toISOString().slice(0, 10)
  const dueUtcDay = dueDate
    ? new Date(dueDate * 1000).toISOString().slice(0, 10)
    : null
  const isOverdue =
    dueUtcDay !== null &&
    dueUtcDay < currentUtcDay &&
    stateCategory !== 'completed'

  return (
    <span>
      {formatDate(dueDate)}
      {isOverdue ? <span className="text-bad ml-1">Overdue</span> : null}
    </span>
  )
}

function formatEstimate(estimate: number | null): string {
  return estimate === null ? '' : String(estimate)
}

function dueDateToUtcSeconds(value: string): number | null {
  if (!value) return null
  const milliseconds = Date.parse(`${value}T00:00:00.000Z`)
  return Number.isFinite(milliseconds) ? milliseconds / 1000 : null
}

function utcSecondsToDueDate(value: number | null): string {
  if (value === null) return ''
  return new Date(value * 1000).toISOString().slice(0, 10)
}

function memberOptions(
  assigneeOptions: readonly { userId: string; label: string }[],
  userLabels: Readonly<Record<string, string>>,
  assigneeUserId: string | null
): { id: string; name: string }[] {
  const options: { id: string; name: string }[] = []
  const ids = new Set<string>()
  for (const { userId, label } of assigneeOptions) {
    if (ids.has(userId)) continue
    ids.add(userId)
    options.push({ id: userId, name: label })
  }
  if (assigneeUserId && !options.some((option) => option.id === assigneeUserId))
    options.push({
      id: assigneeUserId,
      name: userLabels[assigneeUserId] ?? 'Unknown member',
    })
  return options
}

export function IssuePriorityControl({
  issueRef,
  revision,
  priority,
  canEdit,
}: ControlProps & { priority: IssuePriority }) {
  const { mutate, pending } = useIssuePropertyMutation(issueRef, revision)
  const [selected, setSelected] = useState<IssuePriority>(priority)
  const [serverPriority, setServerPriority] = useState(priority)

  if (serverPriority !== priority) {
    setServerPriority(priority)
    setSelected(priority)
  }

  if (!canEdit)
    return <span title={READ_ONLY_TITLE}>{formatIssuePriority(priority)}</span>

  return (
    <NativeSelect
      aria-label="Priority"
      value={selected}
      disabled={pending}
      onChange={(event) => {
        const next = event.target.value as IssuePriority
        setSelected(next)
        void mutate(
          { priority: next },
          {
            inverse: { priority: selected },
            onRollback: () => setSelected(priority),
          }
        )
      }}
      className="w-32 max-w-full"
    >
      {PRIORITIES.map((value) => (
        <option key={value} value={value}>
          {formatIssuePriority(value)}
        </option>
      ))}
    </NativeSelect>
  )
}

export function IssueTypeControl({
  issueRef,
  revision,
  canEdit,
  typeKey,
  types,
}: ControlProps & {
  typeKey: string
  types: readonly { key: string; name: string }[]
}) {
  const { mutate, pending } = useIssuePropertyMutation(issueRef, revision)
  const [selected, setSelected] = useState(typeKey)
  const [serverTypeKey, setServerTypeKey] = useState(typeKey)

  if (serverTypeKey !== typeKey) {
    setServerTypeKey(typeKey)
    setSelected(typeKey)
  }

  if (!canEdit)
    return (
      <span title={READ_ONLY_TITLE}>
        {types.find((type) => type.key === typeKey)?.name ?? typeKey}
      </span>
    )

  return (
    <NativeSelect
      aria-label="Type"
      value={selected}
      disabled={pending}
      onChange={(event) => {
        const next = event.target.value
        setSelected(next)
        void mutate(
          { typeKey: next },
          {
            inverse: { typeKey: selected },
            onRollback: () => setSelected(typeKey),
          }
        )
      }}
      className="w-32 max-w-full"
    >
      {types.map((type) => (
        <option key={type.key} value={type.key}>
          {type.name}
        </option>
      ))}
    </NativeSelect>
  )
}

export function IssueAssigneeControl({
  issueRef,
  revision,
  assigneeUserId,
  userLabels,
  assigneeOptions,
  currentUserId,
  canEdit,
}: ControlProps & {
  assigneeUserId: string | null
  userLabels: Readonly<Record<string, string>>
  assigneeOptions: readonly { userId: string; label: string }[]
  currentUserId: string
}) {
  const { mutate, pending } = useIssuePropertyMutation(issueRef, revision)
  const [selected, setSelected] = useState(assigneeUserId)
  const [serverAssignee, setServerAssignee] = useState(assigneeUserId)

  if (serverAssignee !== assigneeUserId) {
    setServerAssignee(assigneeUserId)
    setSelected(assigneeUserId)
  }

  if (!canEdit)
    return (
      <span title={READ_ONLY_TITLE}>
        <AssigneeValue
          assigneeUserId={assigneeUserId}
          userLabels={userLabels}
        />
      </span>
    )

  const options = memberOptions(assigneeOptions, userLabels, assigneeUserId)

  return (
    <span className="flex min-w-0 flex-col items-end gap-1">
      <RecordSelect
        kind="person"
        aria-label="Assignee"
        placeholder="Not assigned"
        clearLabel="Not assigned"
        value={selected ?? ''}
        disabled={pending}
        options={options.map((option) => ({
          value: option.id,
          name: option.name,
        }))}
        onValueChange={(value) => {
          const next = value || null
          if (next === selected) return
          setSelected(next)
          void mutate(
            { assigneeUserId: next },
            {
              inverse: { assigneeUserId: selected },
              onRollback: () => setSelected(assigneeUserId),
            }
          )
        }}
        className="w-40 max-w-full"
      />
      {currentUserId !== assigneeUserId ? (
        <ActionButton
          variant="ghost"
          size="sm"
          className="text-caption h-auto px-1 py-0.5"
          busy={pending}
          onClick={() => {
            setSelected(currentUserId)
            void mutate(
              { assigneeUserId: currentUserId },
              {
                inverse: { assigneeUserId: selected },
                onRollback: () => setSelected(assigneeUserId),
              }
            )
          }}
        >
          Assign to me
        </ActionButton>
      ) : null}
    </span>
  )
}

export function IssueLabelsControl({
  issueRef,
  revision,
  labels,
  canEdit,
}: ControlProps & { labels: Issue['labels'] }) {
  const { mutate, pending } = useIssuePropertyMutation(issueRef, revision)
  const [selectedIds, setSelectedIds] = useState<readonly string[]>(
    labels.map((label) => label.id)
  )
  const [serverLabels, setServerLabels] = useState(labels)
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<readonly Label[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  if (serverLabels !== labels) {
    setServerLabels(labels)
    setSelectedIds(labels.map((label) => label.id))
  }

  async function loadOptions() {
    setLoading(true)
    setLoadError(null)
    const result = await labelsClient.list()
    setLoading(false)
    if (result.error || !result.data) {
      setLoadError(result.error?.message ?? 'Labels could not be loaded.')
      return
    }
    setOptions(result.data.data)
  }

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (next && options === null && !loading) void loadOptions()
  }

  function toggleLabel(labelId: string) {
    const previous = selectedIds
    const next = toggleLabelSelection(options ?? [], previous, labelId)
    setSelectedIds(next)
    void mutate(
      { labelIds: next },
      {
        inverse: { labelIds: [...previous] },
        onRollback: () => setSelectedIds(previous),
      }
    )
  }

  if (!canEdit)
    return (
      <span title={READ_ONLY_TITLE}>
        <LabelValues labels={labels} />
      </span>
    )

  const selectedLabels = labels.filter((label) =>
    selectedIds.includes(label.id)
  )

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        aria-label="Edit labels"
        className="focus-visible:outline-info inline-flex max-w-full min-w-0 cursor-pointer flex-wrap items-center justify-end gap-x-2 gap-y-0.5 rounded-sm text-right focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {selectedLabels.length ? (
          <LabelValues labels={selectedLabels} />
        ) : (
          <span className="text-fg-muted">—</span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Labels"
        className="max-h-72 overflow-y-auto"
      >
        <p className="text-fg text-small font-medium">Labels</p>
        {loading ? (
          <p className="text-fg-muted text-small">
            <Spinner aria-label="Loading labels" />
          </p>
        ) : loadError ? (
          <div className="flex flex-col items-start gap-2">
            <p role="alert" className="text-bad text-small">
              {loadError}
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void loadOptions()}
            >
              Try again
            </Button>
          </div>
        ) : options && options.length ? (
          <LabelGroupPicker
            labels={options}
            selectedIds={selectedIds}
            disabled={pending}
            onToggle={toggleLabel}
          />
        ) : (
          <p className="text-fg-muted text-small">No labels yet.</p>
        )}
      </PopoverContent>
    </Popover>
  )
}

export function IssueEstimateControl({
  issueRef,
  revision,
  estimate,
  canEdit,
}: ControlProps & { estimate: number | null }) {
  const { mutate, pending } = useIssuePropertyMutation(issueRef, revision)
  const [draft, setDraft] = useState(formatEstimate(estimate))
  const [serverEstimate, setServerEstimate] = useState(estimate)
  const cancelRef = useRef(false)

  if (serverEstimate !== estimate) {
    setServerEstimate(estimate)
    setDraft(formatEstimate(estimate))
  }

  function commitEstimate() {
    const trimmed = draft.trim()
    if (trimmed === '') {
      if (estimate === null) return
      setDraft('')
      void mutate(
        { estimate: null },
        {
          inverse: { estimate },
          onRollback: () => setDraft(formatEstimate(estimate)),
        }
      )
      return
    }

    const parsed = Number(trimmed)
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
      setDraft(formatEstimate(estimate))
      return
    }
    if (parsed === estimate) {
      setDraft(formatEstimate(estimate))
      return
    }

    setDraft(String(parsed))
    void mutate(
      { estimate: parsed },
      {
        inverse: { estimate },
        onRollback: () => setDraft(formatEstimate(estimate)),
      }
    )
  }

  if (!canEdit)
    return (
      <span title={READ_ONLY_TITLE}>
        {estimate === null ? '—' : `${estimate} points`}
      </span>
    )

  return (
    <Input
      aria-label="Estimate"
      type="number"
      min={0}
      max={100}
      step={1}
      value={draft}
      disabled={pending}
      placeholder="—"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (cancelRef.current) {
          cancelRef.current = false
          setDraft(formatEstimate(estimate))
          return
        }
        commitEstimate()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          cancelRef.current = true
          setDraft(formatEstimate(estimate))
          event.currentTarget.blur()
        }
      }}
      className="w-24 text-right"
    />
  )
}

export function IssueDueDateControl({
  issueRef,
  revision,
  dueDate,
  stateCategory,
  canEdit,
}: ControlProps & {
  dueDate: number | null
  stateCategory?: string
}) {
  const { mutate, pending } = useIssuePropertyMutation(issueRef, revision)
  const [draft, setDraft] = useState(utcSecondsToDueDate(dueDate))
  const [serverDueDate, setServerDueDate] = useState(dueDate)

  if (serverDueDate !== dueDate) {
    setServerDueDate(dueDate)
    setDraft(utcSecondsToDueDate(dueDate))
  }

  function commitDueDate(value: string) {
    const previous = draft
    setDraft(value)
    void mutate(
      { dueDate: dueDateToUtcSeconds(value) },
      {
        inverse: { dueDate: dueDateToUtcSeconds(previous) },
        onRollback: () => setDraft(previous),
      }
    )
  }

  if (!canEdit)
    return (
      <span title={READ_ONLY_TITLE}>
        <DueDateValue dueDate={dueDate} stateCategory={stateCategory} />
      </span>
    )

  return (
    <span className="flex min-w-0 items-center justify-end gap-1">
      <Input
        aria-label="Due date"
        type="date"
        value={draft}
        disabled={pending}
        onChange={(event) => commitDueDate(event.target.value)}
        className="w-40 max-w-full"
      />
      {draft ? (
        <ActionButton
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Clear due date"
          title="Clear due date"
          busy={pending}
          onClick={() => commitDueDate('')}
        >
          <XMarkIcon aria-hidden="true" />
        </ActionButton>
      ) : null}
    </span>
  )
}

export type IntroducedInReleaseOption = {
  id: string
  projectId: string
  name: string
  version: string | null
}

export function formatIntroducedInReleaseLabel(
  release: IntroducedInReleaseOption
): string {
  return release.version ? `${release.name} (${release.version})` : release.name
}

export function IssueIntroducedInReleaseControl({
  issueRef,
  revision,
  introducedInReleaseId,
  releases,
  projectId,
  canEdit,
}: ControlProps & {
  introducedInReleaseId: string | null
  releases: readonly IntroducedInReleaseOption[]
  /** The issue's project, whose releases the search offers. */
  projectId: string | null
}) {
  const { mutate, pending } = useIssuePropertyMutation(issueRef, revision)
  const [draft, setDraft] = useState(introducedInReleaseId ?? '')
  const [serverValue, setServerValue] = useState(introducedInReleaseId)

  if (serverValue !== introducedInReleaseId) {
    setServerValue(introducedInReleaseId)
    setDraft(introducedInReleaseId ?? '')
  }

  const current = releases.find((release) => release.id === draft)

  if (!canEdit) {
    return (
      <span title={READ_ONLY_TITLE} className="text-fg-muted">
        {current ? formatIntroducedInReleaseLabel(current) : 'None'}
      </span>
    )
  }

  return (
    <RecordSelect
      kind="release"
      projectId={projectId ?? undefined}
      // TODO(guidance): "Introduced in" control aria-label has no copy in guidance/ui-copy.md.
      aria-label="Introduced in"
      placeholder="None"
      clearLabel="None"
      value={draft}
      disabled={pending}
      options={releases.map((release) => ({
        value: release.id,
        name: formatIntroducedInReleaseLabel(release),
      }))}
      onValueChange={(next) => {
        if (next === draft) return
        const previous = draft
        setDraft(next)
        void mutate(
          { introducedInReleaseId: next || null },
          {
            inverse: { introducedInReleaseId: previous || null },
            onRollback: () => setDraft(previous),
          }
        )
      }}
      className="w-40 max-w-full"
    />
  )
}
