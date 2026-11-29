'use client'

import type {
  IssueDependencyType,
  IssueRelationType,
} from '@876/projects/contracts'
import Link from 'next/link'
import { XMarkIcon } from '@/components/ui/icons'
import { toast } from '@/components/ui/components/sonner'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import {
  ProjectsIssueRefRow,
  ProjectsRailSection,
} from '@/design-system/layout/projects-rail'
import {
  StatusDot,
  toneForStateCategory,
} from '@/design-system/data/status-dot'
import {
  ProjectsPopover,
  ProjectsPopoverContent,
  ProjectsPopoverTrigger,
} from '@/design-system/overlays/projects-popover'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

import { WorkItemCombobox } from './work-item-combobox.js'
import { issueLinksClient } from '@/lib/client/issue-links'

import type {
  DependencyLink,
  RelationLink,
  WorkItemOption,
} from '@/types/issues'

type Props = {
  issueRef: string
  issueId: string
  projectId: string | null
  relations: readonly RelationLink[]
  dependencies: readonly DependencyLink[]
  issueStateCategory?: string
  canEdit?: boolean
}

type RelationChoice = 'relates-to' | 'blocks' | 'blocked-by' | 'duplicates'
const DEPENDENCY_TYPES: readonly IssueDependencyType[] = [
  'finish-to-start',
  'start-to-start',
  'finish-to-finish',
  'start-to-finish',
]

export function formatLag(minutes: number): string {
  if (!minutes) return ''
  const sign = minutes < 0 ? '−' : '+'
  const amount = Math.abs(minutes)
  if (amount % 1_440 === 0) return `${sign}${amount / 1_440}d`
  if (amount % 60 === 0) return `${sign}${amount / 60}h`
  return `${sign}${amount}m`
}

function dependencyCode(type: IssueDependencyType): string {
  switch (type) {
    case 'finish-to-start':
      return 'FS'
    case 'start-to-start':
      return 'SS'
    case 'finish-to-finish':
      return 'FF'
    case 'start-to-finish':
      return 'SF'
  }
}

function dependencyName(type: IssueDependencyType): string {
  return type.replaceAll('-', ' ')
}

function dependencyTooltip(type: IssueDependencyType, lagMinutes: number) {
  const lag = Math.abs(lagMinutes)
  if (!lag) return dependencyName(type)
  const unit = lag % 1_440 === 0 ? 'day' : lag % 60 === 0 ? 'hour' : 'minute'
  const count =
    lag % 1_440 === 0 ? lag / 1_440 : lag % 60 === 0 ? lag / 60 : lag
  return `${dependencyName(type)}, ${count} ${unit}${count === 1 ? '' : 's'} lag`
}

export function relationGroup(link: RelationLink): string {
  if (link.type === 'blocks')
    return link.direction === 'incoming' ? 'Blocked by' : 'Blocks'
  if (link.type === 'duplicates') {
    if (!link.directed) return 'Related duplicate'
    return link.direction === 'incoming' ? 'Duplicated by' : 'Duplicate of'
  }
  return 'Relates to'
}

export function IssueLinksPanel({
  issueRef,
  issueId,
  projectId,
  relations,
  dependencies,
  issueStateCategory = 'todo',
  canEdit = true,
}: Props) {
  const router = useRouter()
  const relationBoxId = useId()
  const dependencyBoxId = useId()
  const [relationRows, setRelationRows] = useState([...relations])
  const [dependencyRows, setDependencyRows] = useState([...dependencies])
  const [relationOpen, setRelationOpen] = useState(false)
  const [dependencyOpen, setDependencyOpen] = useState(false)
  const [relationChoice, setRelationChoice] =
    useState<RelationChoice>('relates-to')
  const [dependencyRole, setDependencyRole] = useState<
    'predecessor' | 'successor'
  >('predecessor')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const [serverRelations, setServerRelations] = useState(relations)
  if (serverRelations !== relations) {
    setServerRelations(relations)
    setRelationRows([...relations])
  }
  const [serverDependencies, setServerDependencies] = useState(dependencies)
  if (serverDependencies !== dependencies) {
    setServerDependencies(dependencies)
    setDependencyRows([...dependencies])
  }

  const predecessors = dependencyRows.filter(
    (link) => link.role === 'predecessor'
  )
  const successors = dependencyRows.filter((link) => link.role === 'successor')
  const waitingCount = predecessors.filter(
    (link) => !['completed', 'canceled'].includes(link.item.stateCategory ?? '')
  ).length
  const relationIds = [issueId, ...relationRows.map((link) => link.item.id)]
  const dependencyIds = [issueId, ...dependencyRows.map((link) => link.item.id)]

  async function addRelation(item: WorkItemOption) {
    if (pending || !canEdit) return
    const blockedBy = relationChoice === 'blocked-by'
    const storedType: IssueRelationType =
      relationChoice === 'blocked-by' ? 'blocks' : relationChoice
    const optimistic: RelationLink = {
      id: `pending-${Date.now()}`,
      type: storedType,
      directed: false,
      direction: blockedBy ? 'incoming' : 'outgoing',
      item,
    }
    const before = relationRows
    setRelationRows((current) => [...current, optimistic])
    setPending(true)
    setError('')
    const result = await issueLinksClient.relations.create(
      blockedBy ? item.identifier : issueRef,
      { targetIssueId: blockedBy ? issueId : item.id, type: storedType }
    )
    setPending(false)
    if (result.error) {
      setRelationRows(before)
      setError(result.error.message)
      return
    }
    toast.success('Relationship added')
    router.refresh()
  }

  async function removeRelation(link: RelationLink) {
    if (pending || !canEdit) return
    const before = relationRows
    setRelationRows((current) => current.filter((row) => row.id !== link.id))
    setPending(true)
    setError('')
    const result = await issueLinksClient.relations.delete(issueRef, link.id)
    setPending(false)
    if (result.error) {
      setRelationRows(before)
      setError(result.error.message)
      return
    }
    toast.success('Relationship removed')
    router.refresh()
  }

  async function addDependency(item: WorkItemOption) {
    if (pending || !canEdit) return
    const role = dependencyRole
    const optimistic: DependencyLink = {
      id: `pending-${Date.now()}`,
      role,
      type: 'finish-to-start',
      lagMinutes: 0,
      item,
    }
    const before = dependencyRows
    setDependencyRows((current) => [...current, optimistic])
    setPending(true)
    setError('')
    const result = await issueLinksClient.dependencies.create(issueRef, {
      predecessorIssueId: role === 'predecessor' ? item.id : issueId,
      successorIssueId: role === 'predecessor' ? issueId : item.id,
      type: 'finish-to-start',
      lagMinutes: 0,
    })
    setPending(false)
    if (result.error) {
      setDependencyRows(before)
      setError(result.error.message)
      return
    }
    toast.success('Dependency added')
    router.refresh()
  }

  async function updateDependency(
    link: DependencyLink,
    input: { type: IssueDependencyType; lagMinutes: number }
  ) {
    if (pending || !canEdit) return
    const before = dependencyRows
    setDependencyRows((current) =>
      current.map((row) => (row.id === link.id ? { ...row, ...input } : row))
    )
    setPending(true)
    setError('')
    const result = await issueLinksClient.dependencies.update(
      issueRef,
      link.id,
      input
    )
    setPending(false)
    if (result.error) {
      setDependencyRows(before)
      setError(result.error.message)
      return
    }
    router.refresh()
  }

  async function removeDependency(link: DependencyLink) {
    if (pending || !canEdit) return
    const before = dependencyRows
    setDependencyRows((current) => current.filter((row) => row.id !== link.id))
    setPending(true)
    setError('')
    const result = await issueLinksClient.dependencies.delete(issueRef, link.id)
    setPending(false)
    if (result.error) {
      setDependencyRows(before)
      setError(result.error.message)
      return
    }
    toast.success('Dependency removed')
    router.refresh()
  }

  const groups = [
    'Blocked by',
    'Blocks',
    'Relates to',
    'Related duplicate',
    'Duplicate of',
    'Duplicated by',
  ]
    .map((name) => ({
      name,
      links: relationRows.filter((link) => relationGroup(link) === name),
    }))
    .filter((group) => group.links.length > 0)

  return (
    <>
      <ProjectsRailSection
        title="Relationships"
        summary={relationRows.length ? String(relationRows.length) : 'None'}
        defaultOpen={relations.length > 0}
      >
        <div className="space-y-2">
          {error ? (
            <p role="alert" className="text-bad text-xs">
              {error}
            </p>
          ) : null}
          {groups.length ? (
            groups.map((group) => (
              <div key={group.name} className="space-y-1.5">
                <h4 className="text-fg-muted mt-3 text-xs font-medium first:mt-0">
                  {group.name}
                </h4>
                {group.links.map((link) => (
                  <ProjectsIssueRefRow
                    key={link.id}
                    identifier={link.item.identifier}
                    title={link.item.title}
                    href={`/issues/${encodeURIComponent(link.item.identifier)}`}
                    stateCategory={link.item.stateCategory ?? 'todo'}
                    stateName={link.item.stateName}
                    onRemove={
                      canEdit ? () => void removeRelation(link) : undefined
                    }
                  />
                ))}
              </div>
            ))
          ) : (
            <p className="text-fg-muted text-xs">
              Nothing linked yet. Add a blocker, duplicate or related issue.
            </p>
          )}
          {canEdit ? (
            relationOpen ? (
              <div id={relationBoxId} className="flex items-center gap-2 pt-1">
                <ProjectsNativeSelect
                  aria-label="Relationship type"
                  value={relationChoice}
                  onChange={(event) =>
                    setRelationChoice(event.target.value as RelationChoice)
                  }
                  className="w-28 shrink-0"
                >
                  <option value="relates-to">Relates to</option>
                  <option value="blocks">Blocks</option>
                  <option value="blocked-by">Is blocked by</option>
                  <option value="duplicates">Related duplicate</option>
                </ProjectsNativeSelect>
                <WorkItemCombobox
                  projectId={projectId}
                  excludedIds={relationIds}
                  onSelect={(item) => void addRelation(item)}
                  onEscape={() => setRelationOpen(false)}
                />
                <button
                  type="button"
                  aria-label="Close add relationship"
                  onClick={() => setRelationOpen(false)}
                  className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-fg/[0.06] inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <XMarkIcon aria-hidden="true" className="size-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setRelationOpen(true)}
                className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex h-8 cursor-pointer items-center rounded-md px-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                ＋ Add relationship
              </button>
            )
          ) : null}
        </div>
      </ProjectsRailSection>

      <ProjectsRailSection
        title="Dependencies"
        summary={
          waitingCount ? (
            <span className="text-warn">Waiting on {waitingCount}</span>
          ) : dependencyRows.length ? (
            'Clear'
          ) : (
            'None'
          )
        }
        defaultOpen={dependencies.length > 0}
      >
        <div className="space-y-2">
          {error ? (
            <p role="alert" className="text-bad text-xs">
              {error}
            </p>
          ) : null}
          {!dependencyRows.length ? (
            <p className="text-fg-muted text-xs">
              No dependencies. Add what must finish first, or what waits on
              this.
            </p>
          ) : (
            <div className="border-line relative ml-[7px] space-y-1 border-l-2 pl-4">
              {predecessors.length ? (
                <p className="text-fg-muted text-xs font-medium">Blocked by</p>
              ) : null}
              {predecessors.map((link) => (
                <DependencyNode
                  key={link.id}
                  link={link}
                  waiting={
                    !['completed', 'canceled'].includes(
                      link.item.stateCategory ?? ''
                    )
                  }
                  canEdit={canEdit}
                  pending={pending}
                  onSave={updateDependency}
                  onRemove={removeDependency}
                />
              ))}
              <div className="bg-surface-2 relative flex min-h-8 items-center gap-2 rounded-md px-2 text-xs">
                <span
                  aria-label={`This issue, ${issueStateCategory}`}
                  title={`This issue, ${issueStateCategory}`}
                  className="bg-primary absolute top-1/2 -left-[22px] size-3.5 -translate-y-1/2 rounded-full"
                />
                <span className="text-fg font-medium">This issue</span>
                <span className="text-fg-muted font-mono">{issueRef}</span>
              </div>
              {successors.length ? (
                <p className="text-fg-muted pt-1 text-xs font-medium">Blocks</p>
              ) : null}
              {successors.map((link) => (
                <DependencyNode
                  key={link.id}
                  link={link}
                  waiting={false}
                  canEdit={canEdit}
                  pending={pending}
                  onSave={updateDependency}
                  onRemove={removeDependency}
                />
              ))}
            </div>
          )}
          {canEdit ? (
            dependencyOpen ? (
              <div
                id={dependencyBoxId}
                className="flex items-center gap-2 pt-1"
              >
                <ProjectsNativeSelect
                  aria-label="Dependency direction"
                  value={dependencyRole}
                  onChange={(event) =>
                    setDependencyRole(
                      event.target.value as 'predecessor' | 'successor'
                    )
                  }
                  className="w-28 shrink-0"
                >
                  <option value="predecessor">Waits on</option>
                  <option value="successor">Unblocks</option>
                </ProjectsNativeSelect>
                <WorkItemCombobox
                  projectId={projectId}
                  excludedIds={dependencyIds}
                  onSelect={(item) => void addDependency(item)}
                  onEscape={() => setDependencyOpen(false)}
                />
                <button
                  type="button"
                  aria-label="Close add dependency"
                  onClick={() => setDependencyOpen(false)}
                  className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-fg/[0.06] inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <XMarkIcon aria-hidden="true" className="size-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setDependencyOpen(true)}
                className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex h-8 cursor-pointer items-center rounded-md px-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                ＋ Add dependency
              </button>
            )
          ) : null}
        </div>
      </ProjectsRailSection>
    </>
  )
}

function DependencyNode({
  link,
  waiting,
  canEdit,
  pending,
  onSave,
  onRemove,
}: {
  link: DependencyLink
  waiting: boolean
  canEdit: boolean
  pending: boolean
  onSave: (
    link: DependencyLink,
    value: { type: IssueDependencyType; lagMinutes: number }
  ) => void
  onRemove: (link: DependencyLink) => void
}) {
  const [type, setType] = useState<IssueDependencyType>(link.type)
  const [amount, setAmount] = useState(String(Math.abs(link.lagMinutes)))
  const [unit, setUnit] = useState<'minutes' | 'hours' | 'days'>(
    Math.abs(link.lagMinutes) % 1_440 === 0
      ? 'days'
      : Math.abs(link.lagMinutes) % 60 === 0
        ? 'hours'
        : 'minutes'
  )
  const [sign, setSign] = useState(link.lagMinutes < 0 ? -1 : 1)
  const displayAmount =
    Number(amount) *
    (unit === 'days' ? 1_440 : unit === 'hours' ? 60 : 1) *
    sign
  const lag = formatLag(link.lagMinutes)
  const label = `${dependencyCode(link.type)}${lag ? ` ${lag}` : ''}`

  return (
    <div className="relative flex min-h-8 min-w-0 items-center gap-1.5">
      <StatusDot
        tone={toneForStateCategory(link.item.stateCategory, waiting)}
        label={
          waiting
            ? `${link.item.stateName ?? link.item.stateCategory}, waiting`
            : (link.item.stateName ?? link.item.stateCategory)
        }
        className="ring-surface absolute top-1/2 -left-[22px] -translate-y-1/2 ring-2"
      />
      <Link
        href={`/issues/${encodeURIComponent(link.item.identifier)}`}
        className="focus-visible:outline-info shrink-0 rounded-sm font-mono text-xs hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {link.item.identifier}
      </Link>
      <Link
        href={`/issues/${encodeURIComponent(link.item.identifier)}`}
        title={link.item.title}
        className="focus-visible:outline-info text-fg min-w-0 flex-1 truncate rounded-sm text-[0.8125rem] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {link.item.title}
      </Link>
      {canEdit ? (
        <ProjectsPopover>
          <ProjectsPopoverTrigger
            render={
              <button
                type="button"
                title={dependencyTooltip(link.type, link.lagMinutes)}
                aria-label={`${dependencyTooltip(link.type, link.lagMinutes)} for ${link.item.identifier}`}
                className="bg-surface-2 text-fg-muted shrink-0 rounded px-1.5 py-0.5 font-mono text-[0.6875rem]"
              />
            }
          >
            {label}
          </ProjectsPopoverTrigger>
          <ProjectsPopoverContent className="w-64">
            <div className="grid gap-1.5">
              <ProjectsFieldLabel>Type</ProjectsFieldLabel>
              <ProjectsNativeSelect
                value={type}
                onChange={(event) =>
                  setType(event.target.value as IssueDependencyType)
                }
              >
                {DEPENDENCY_TYPES.map((option) => (
                  <option key={option} value={option}>
                    {dependencyName(option)}
                  </option>
                ))}
              </ProjectsNativeSelect>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
              <div className="grid gap-1.5">
                <ProjectsFieldLabel>Lag</ProjectsFieldLabel>
                <ProjectsInput
                  type="number"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </div>
              <ProjectsNativeSelect
                aria-label="Lag unit"
                value={unit}
                onChange={(event) => setUnit(event.target.value as typeof unit)}
              >
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
              </ProjectsNativeSelect>
              <ProjectsNativeSelect
                aria-label="Lag direction"
                value={String(sign)}
                onChange={(event) =>
                  setSign(Number(event.target.value) as -1 | 1)
                }
              >
                <option value="1">+ lag</option>
                <option value="-1">− lead</option>
              </ProjectsNativeSelect>
            </div>
            <div className="flex justify-between gap-2">
              <ProjectsButton
                type="button"
                variant="ghost"
                size="sm"
                className="text-bad"
                disabled={pending}
                onClick={() => onRemove(link)}
              >
                Remove dependency
              </ProjectsButton>
              <ProjectsButton
                type="button"
                size="sm"
                disabled={pending || !Number.isFinite(displayAmount)}
                onClick={() =>
                  onSave(link, { type, lagMinutes: Math.round(displayAmount) })
                }
              >
                Save
              </ProjectsButton>
            </div>
          </ProjectsPopoverContent>
        </ProjectsPopover>
      ) : (
        <span
          title={dependencyTooltip(link.type, link.lagMinutes)}
          className="bg-surface-2 text-fg-muted shrink-0 rounded px-1.5 py-0.5 font-mono text-[0.6875rem]"
        >
          {label}
        </span>
      )}
    </div>
  )
}
