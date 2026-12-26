'use client'

import { personLabel } from '@/lib/people/display'
import type { Label, Project } from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { labelsClient } from '@/lib/client'
import { LabelGroupPicker } from '@/features/projects/components/label-group-picker'
import { toggleLabelSelection } from '@/features/projects/label-groups'
import { formatProjectStatus } from '@/features/projects/status-badges'

import { formatPrecisionDate } from './overview-model.js'
import { projectOverviewClient, type ProjectPatch } from './project-client.js'
import {
  useProjectMutation,
  type ProjectConflict,
} from './use-project-mutation.js'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Callout } from '@/design-system/data/callout'
import { RecordSelect } from '@/features/pickers/record-select'

export const PROJECT_STATUS_OPTIONS = [
  'planned',
  'active',
  'paused',
  'completed',
  'canceled',
] as const
const PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'] as const
const DEPENDENCY_CONFLICT_OPTIONS = {
  off: 'Off',
  advisory: 'Warn after saving',
  strict: 'Block conflicting edits',
} as const
const DEPENDENCY_RULE_OPTIONS = {
  completed: 'Predecessor is done',
  merged: 'Pull request merged',
  deployed: 'Deployed',
  accepted: 'Accepted',
} as const
const PRECISIONS = ['day', 'month', 'quarter', 'half', 'year'] as const
const READ_ONLY = "You don't have permission to edit projects"

type Mutation = ReturnType<typeof useProjectMutation>

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  description: 'Summary',
  status: 'Status',
  priority: 'Priority',
  leadUserId: 'Lead',
  dependencyConflictMode: 'Dependency conflicts',
  defaultDependencySatisfiedWhen: 'Dependency rule',
  startDate: 'Start date',
  targetDate: 'Target date',
  startDatePrecision: 'Start precision',
  targetDatePrecision: 'Target precision',
}

function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function display(
  key: string,
  value: unknown,
  project: Project,
  memberLabels: Readonly<Record<string, string>>
): string {
  if (value === null || value === undefined || value === '') return 'Empty'
  switch (key) {
    case 'status':
      return formatProjectStatus(value as Project['status'])
    case 'priority':
    case 'startDatePrecision':
    case 'targetDatePrecision':
      return titleCase(String(value))
    case 'leadUserId':
      return memberLabels[String(value)] ?? 'Unknown member'
    case 'startDate':
      return formatPrecisionDate(value as number, project.startDatePrecision)
    case 'targetDate':
      return formatPrecisionDate(value as number, project.targetDatePrecision)
    default:
      return String(value)
  }
}

/** Shows what the user tried to save next to what the project says now. */
export function ConflictBanner({
  project,
  conflict,
  memberLabels,
  mutation,
}: {
  project: Project
  conflict: ProjectConflict
  memberLabels: Readonly<Record<string, string>>
  mutation: Mutation
}) {
  const rows = Object.entries(conflict.patch)
    .filter(([key]) => key !== 'expectedRevision')
    .map(([key, mine]) => ({
      key,
      mine: display(key, mine, project, memberLabels),
      current: display(
        key,
        (project as Record<string, unknown>)[key],
        project,
        memberLabels
      ),
    }))
  return (
    <div
      role="alert"
      className="border-warn/50 bg-warn/5 rounded-card border p-3"
    >
      <p className="text-fg text-small font-medium">
        This project changed while you were editing. Your edit was not saved.
      </p>
      <ul className="text-small mt-2 flex flex-col gap-1">
        {rows.map((row) => (
          <li key={row.key}>
            <span className="font-medium">
              {FIELD_LABELS[row.key] ?? row.key}
            </span>
            {': your draft '}
            <q>{row.mine}</q>
            {', now '}
            <q>{row.current}</q>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton
          size="sm"
          className="max-sm:min-h-11"
          busy={mutation.pending}
          onClick={() => void mutation.save(conflict.patch)}
        >
          Retry my change
        </ActionButton>
        <Button
          size="sm"
          variant="secondary"
          className="max-sm:min-h-11"
          onClick={mutation.dismissConflict}
        >
          Discard my change
        </Button>
      </div>
    </div>
  )
}

export function ProjectNameEditor({
  project,
  canEdit,
  mutation,
}: {
  project: Project
  canEdit: boolean
  mutation: Mutation
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(project.name)
  const [empty, setEmpty] = useState(false)

  async function commit() {
    const name = draft.trim()
    if (name === '') return setEmpty(true)
    if (name === project.name) return setEditing(false)
    setEmpty(false)
    // A failed save (including a 409) keeps the editor open with the draft.
    if (await mutation.save({ name })) setEditing(false)
  }

  if (!canEdit) return project.name
  if (editing)
    return (
      <span className="flex min-w-0 flex-col gap-1">
        <Input
          aria-label="Project name"
          aria-invalid={empty || undefined}
          value={draft}
          autoFocus
          disabled={mutation.pending}
          onChange={(event) => {
            setDraft(event.target.value)
            setEmpty(false)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void commit()
            } else if (event.key === 'Escape') {
              setDraft(project.name)
              setEditing(false)
            }
          }}
          className="text-lg font-medium"
        />
        <span className="flex gap-2">
          <ActionButton
            size="sm"
            className="max-sm:min-h-11"
            onClick={() => void commit()}
            busy={mutation.pending}
          >
            Save name
          </ActionButton>
          <Button
            size="sm"
            variant="secondary"
            className="max-sm:min-h-11"
            onClick={() => {
              setDraft(project.name)
              setEmpty(false)
              setEditing(false)
              mutation.dismissConflict()
            }}
          >
            Cancel
          </Button>
        </span>
        {empty ? (
          <span role="alert" className="text-bad text-caption">
            Enter a name.
          </span>
        ) : null}
      </span>
    )
  return (
    <span className="flex min-w-0 items-start gap-2">
      <span className="min-w-0">{project.name}</span>
      <Button
        variant="ghost"
        size="sm"
        className="max-sm:min-h-11 max-sm:min-w-11"
        aria-label="Edit name"
        onClick={() => {
          setDraft(project.name)
          setEditing(true)
        }}
      >
        Edit
      </Button>
    </span>
  )
}

function SummaryEditor({
  project,
  canEdit,
  mutation,
}: {
  project: Project
  canEdit: boolean
  mutation: Mutation
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(project.description ?? '')
  const text = project.description?.trim()
  if (editing)
    return (
      <div className="flex flex-col gap-2">
        <Textarea
          aria-label="Project summary"
          value={draft}
          autoFocus
          disabled={mutation.pending}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex gap-2">
          <ActionButton
            size="sm"
            className="max-sm:min-h-11"
            busy={mutation.pending}
            onClick={async () => {
              const next = draft.trim() === '' ? null : draft.trim()
              if (next === (project.description ?? null))
                return setEditing(false)
              if (await mutation.save({ description: next })) setEditing(false)
            }}
          >
            Save summary
          </ActionButton>
          <Button
            size="sm"
            variant="secondary"
            className="max-sm:min-h-11"
            onClick={() => {
              setDraft(project.description ?? '')
              setEditing(false)
              mutation.dismissConflict()
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    )
  return (
    <div className="flex min-w-0 items-start gap-2">
      <p className="text-fg-body text-small min-w-0 break-words whitespace-pre-wrap">
        {text || (canEdit ? 'No summary yet.' : '')}
      </p>
      {canEdit ? (
        <Button
          variant="ghost"
          size="sm"
          className="max-sm:min-h-11 max-sm:min-w-11"
          aria-label="Edit summary"
          onClick={() => {
            setDraft(project.description ?? '')
            setEditing(true)
          }}
        >
          Edit
        </Button>
      ) : null}
    </div>
  )
}

function secondsToInput(value: number | null) {
  return value === null ? '' : new Date(value * 1000).toISOString().slice(0, 10)
}
function inputToSeconds(value: string): number | null {
  if (!value) return null
  const ms = Date.parse(`${value}T00:00:00.000Z`)
  return Number.isFinite(ms) ? ms / 1000 : null
}

function DateRow({
  kind,
  project,
  canEdit,
  mutation,
}: {
  kind: 'start' | 'target'
  project: Project
  canEdit: boolean
  mutation: Mutation
}) {
  const dateKey = kind === 'start' ? 'startDate' : 'targetDate'
  const precisionKey =
    kind === 'start' ? 'startDatePrecision' : 'targetDatePrecision'
  const date = project[dateKey]
  const precision = project[precisionKey]
  const [dateDraft, setDateDraft] = useState(secondsToInput(date))
  const [precisionDraft, setPrecisionDraft] = useState(precision)
  const label = kind === 'start' ? 'Start' : 'Target'
  if (!canEdit)
    return <span title={READ_ONLY}>{formatPrecisionDate(date, precision)}</span>
  const dirty =
    dateDraft !== secondsToInput(date) || precisionDraft !== precision
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Input
        type="date"
        aria-label={`${label} date`}
        value={dateDraft}
        disabled={mutation.pending}
        onChange={(event) => setDateDraft(event.target.value)}
        className="w-40 max-sm:min-h-11"
      />
      <NativeSelect
        aria-label={`${label} date precision`}
        value={precisionDraft}
        disabled={mutation.pending}
        onChange={(event) =>
          setPrecisionDraft(event.target.value as typeof precision)
        }
        className="w-28 max-sm:min-h-11"
      >
        {PRECISIONS.map((value) => (
          <option key={value} value={value}>
            {titleCase(value)}
          </option>
        ))}
      </NativeSelect>
      {dirty ? (
        <ActionButton
          size="sm"
          className="max-sm:min-h-11"
          busy={mutation.pending}
          onClick={() =>
            void mutation.save({
              [dateKey]: inputToSeconds(dateDraft),
              [precisionKey]: precisionDraft,
            } as ProjectPatch)
          }
        >
          Save {label.toLowerCase()} date
        </ActionButton>
      ) : null}
      <span className="text-fg-muted text-caption">
        {formatPrecisionDate(date, precision)}
      </span>
    </span>
  )
}

function LabelsRow({
  project,
  labels,
  canEdit,
}: {
  project: Project
  labels: readonly Label[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<readonly Label[] | null>(null)
  const [selected, setSelected] = useState(labels.map((label) => label.id))
  const [message, setMessage] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-1.5" aria-label="Labels">
        {labels.length === 0 ? (
          <li className="text-fg-muted text-small">No labels</li>
        ) : (
          labels.map((label) => (
            <li
              key={label.id}
              className="border-line text-caption rounded-full border px-2 py-0.5"
            >
              {label.name}
            </li>
          ))
        )}
      </ul>
      {canEdit ? (
        <>
          <Button
            size="sm"
            variant="secondary"
            className="w-fit max-sm:min-h-11"
            aria-expanded={open}
            onClick={async () => {
              setOpen((value) => !value)
              if (!options) {
                const result = await labelsClient.list()
                if (result.error) setMessage(result.error.message)
                setOptions(result.data?.data ?? [])
              }
            }}
          >
            Edit labels
          </Button>
          {open && options ? (
            <fieldset className="border-line rounded-card flex flex-col gap-1 border p-2">
              <legend className="text-caption px-1">Project labels</legend>
              {options.length === 0 ? (
                <p className="text-fg-muted text-small">No labels yet.</p>
              ) : (
                <LabelGroupPicker
                  labels={options}
                  selectedIds={selected}
                  onToggle={(id) =>
                    setSelected((current) =>
                      toggleLabelSelection(options, current, id)
                    )
                  }
                />
              )}
              <Button
                size="sm"
                className="w-fit max-sm:min-h-11"
                onClick={async () => {
                  const result = await projectOverviewClient.setLabels(
                    project.id,
                    selected,
                    project.revision
                  )
                  if (result.error) setMessage(result.error.message)
                  else {
                    setMessage(null)
                    setOpen(false)
                    router.refresh()
                  }
                }}
              >
                Save labels
              </Button>
              {message ? (
                <p role="alert" className="text-bad text-caption">
                  {message}
                </p>
              ) : null}
            </fieldset>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

export type PropertiesProps = {
  project: Project
  canEdit: boolean
  memberLabels: Readonly<Record<string, string>>
  teams: ReadonlyArray<{
    teamId: string
    key: string
    name: string
    role: 'lead' | 'contributor'
  }>
  members?: ReadonlyArray<{ userId: string; role: string }>
  labels: readonly Label[]
  memberCount: number
  settingsHref: string
}

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[7rem_1fr] items-start gap-2 py-1.5">
      <dt className="text-fg-muted text-small pt-1.5">{label}</dt>
      <dd className="text-fg text-small min-w-0">{children}</dd>
    </div>
  )
}

/** Every editable property. Controls render only with `canEdit`. */
export function ProjectProperties({
  project,
  canEdit,
  memberLabels,
  teams,
  members: projectMembers,
  labels,
  memberCount,
  settingsHref,
  mutation,
}: PropertiesProps & { mutation: Mutation }) {
  const [status, setStatus] = useState(project.status)
  const [priority, setPriority] = useState(project.priority)
  const [lead, setLead] = useState(project.leadUserId ?? '')
  // Labels are keyed by user ID and membership ID; list each person once.
  const seen = new Set<string>()
  const members = Object.entries(memberLabels).filter(([, name]) => {
    if (seen.has(name)) return false
    seen.add(name)
    return true
  })
  const leadName = project.leadUserId
    ? (memberLabels[project.leadUserId] ?? 'Unknown member')
    : 'No lead'
  return (
    <dl className="divide-line divide-y">
      <Row label="Status">
        {canEdit ? (
          <NativeSelect
            aria-label="Status"
            value={status}
            disabled={mutation.pending}
            onChange={(event) => {
              const next = event.target.value as typeof status
              setStatus(next)
              void mutation.save({ status: next })
            }}
            className="w-40 max-sm:min-h-11"
          >
            {PROJECT_STATUS_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {formatProjectStatus(value)}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span title={READ_ONLY}>{formatProjectStatus(project.status)}</span>
        )}
      </Row>
      <Row label="Priority">
        {canEdit ? (
          <NativeSelect
            aria-label="Priority"
            value={priority}
            disabled={mutation.pending}
            onChange={(event) => {
              const next = event.target.value as typeof priority
              setPriority(next)
              void mutation.save({ priority: next })
            }}
            className="w-40 max-sm:min-h-11"
          >
            {PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {titleCase(value)}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span title={READ_ONLY}>{titleCase(project.priority)}</span>
        )}
      </Row>
      <Row label="Dependency conflicts">
        {canEdit ? (
          <NativeSelect
            aria-label="Dependency conflicts"
            value={project.dependencyConflictMode ?? 'off'}
            disabled={mutation.pending}
            onChange={(event) => {
              const next = event.target
                .value as keyof typeof DEPENDENCY_CONFLICT_OPTIONS
              void mutation.save({ dependencyConflictMode: next })
            }}
            className="w-48 max-sm:min-h-11"
          >
            {Object.entries(DEPENDENCY_CONFLICT_OPTIONS).map(
              ([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              )
            )}
          </NativeSelect>
        ) : (
          <span title={READ_ONLY}>
            {
              DEPENDENCY_CONFLICT_OPTIONS[
                project.dependencyConflictMode ?? 'off'
              ]
            }
          </span>
        )}
      </Row>
      <Row label="Dependency rule">
        {canEdit ? (
          <NativeSelect
            aria-label="Dependency rule"
            value={project.defaultDependencySatisfiedWhen ?? 'completed'}
            disabled={mutation.pending}
            onChange={(event) => {
              const next = event.target
                .value as keyof typeof DEPENDENCY_RULE_OPTIONS
              void mutation.save({ defaultDependencySatisfiedWhen: next })
            }}
            className="w-48 max-sm:min-h-11"
          >
            {Object.entries(DEPENDENCY_RULE_OPTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span title={READ_ONLY}>
            {
              DEPENDENCY_RULE_OPTIONS[
                project.defaultDependencySatisfiedWhen ?? 'completed'
              ]
            }
          </span>
        )}
      </Row>
      <Row label="Lead">
        {canEdit ? (
          <RecordSelect
            kind="person"
            aria-label="Lead"
            value={lead}
            disabled={mutation.pending}
            onValueChange={(next) => {
              setLead(next)
              void mutation.save({ leadUserId: next || null })
            }}
            options={members.map(([id, name]) => ({ value: id, name }))}
            placeholder="No lead"
            clearLabel="No lead"
            className="w-48 max-sm:min-h-11"
          />
        ) : (
          <span title={READ_ONLY}>{leadName}</span>
        )}
      </Row>
      <Row label="Teams">
        {teams.length === 0 ? (
          'No Team'
        ) : (
          <ul>
            {teams.map((team) => (
              <li key={team.teamId}>
                {team.name} ({team.key}){' '}
                <span className="text-fg-muted">
                  {team.role === 'lead' ? 'Lead Team' : 'Contributor'}
                </span>
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <Link
            className="text-info text-caption underline"
            href={settingsHref}
          >
            Manage Teams
          </Link>
        ) : null}
      </Row>
      <Row label="Members">
        {projectMembers && projectMembers.length > 0 ? (
          <ul>
            {projectMembers.map((member) => (
              <li key={member.userId}>
                {personLabel(memberLabels, member.userId, 'Unknown member')}{' '}
                <span className="text-fg-muted">({member.role})</span>
              </li>
            ))}
          </ul>
        ) : (
          <span>
            {memberCount} {memberCount === 1 ? 'member' : 'members'}
          </span>
        )}{' '}
        {canEdit ? (
          <Link
            className="text-info text-caption underline"
            href={settingsHref}
          >
            Manage members
          </Link>
        ) : null}
      </Row>
      <Row label="Start">
        <DateRow
          kind="start"
          project={project}
          canEdit={canEdit}
          mutation={mutation}
        />
      </Row>
      <Row label="Target">
        <DateRow
          kind="target"
          project={project}
          canEdit={canEdit}
          mutation={mutation}
        />
      </Row>
      <Row label="Labels">
        <LabelsRow project={project} labels={labels} canEdit={canEdit} />
      </Row>
    </dl>
  )
}

export { SummaryEditor }

export function ConflictAndErrors({
  project,
  memberLabels,
  mutation,
}: {
  project: Project
  memberLabels: Readonly<Record<string, string>>
  mutation: Mutation
}) {
  return (
    <>
      {mutation.conflict ? (
        <ConflictBanner
          project={project}
          conflict={mutation.conflict}
          memberLabels={memberLabels}
          mutation={mutation}
        />
      ) : null}
      {mutation.error ? (
        <Callout tone="negative" role="alert" label="Not saved">
          {mutation.error}
        </Callout>
      ) : null}
    </>
  )
}
