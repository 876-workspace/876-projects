'use client'

import type {
  IssueDependencyType,
  IssueRelationType,
} from '@876/projects/contracts'
import Link from 'next/link'
import { Badge } from '@876/ui/badge'
import { Button } from '@876/ui/button'
import { Input } from '@876/ui/input'
import { NativeSelect } from '@876/ui/native-select'
import { Popover, PopoverContent, PopoverTrigger } from '@876/ui/popover'
import { toast } from '@876/ui/sonner'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'

import {
  IssueRefRow,
  RailSection,
  stateDotClass,
} from '@876/projects-ui/issue-rail'

import { issuesClient } from '@/lib/client'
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
type SearchStatus = 'idle' | 'searching' | 'ready' | 'failed'
type SearchResult = { options: WorkItemOption[]; status: SearchStatus }
type KeyedSearchResult = { key: string; result: SearchResult }

const NO_SEARCH: SearchResult = { options: [], status: 'idle' }
const DEPENDENCY_TYPES: readonly IssueDependencyType[] = [
  'finish-to-start',
  'start-to-start',
  'finish-to-finish',
  'start-to-finish',
]
const SEARCH_DEBOUNCE_MS = 200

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

function relationGroup(link: RelationLink): string {
  if (link.type === 'blocks')
    return link.direction === 'incoming' ? 'Blocked by' : 'Blocks'
  if (link.type === 'duplicates')
    return link.direction === 'incoming' ? 'Duplicated by' : 'Duplicates'
  return 'Relates to'
}

function useWorkItemSearch({
  query,
  projectId,
  allProjects,
  excludedIds,
  retry,
}: {
  query: string
  projectId: string | null
  allProjects: boolean
  excludedIds: readonly string[]
  retry: number
}): SearchResult {
  const [search, setSearch] = useState<KeyedSearchResult>({
    key: '',
    result: NO_SEARCH,
  })
  const trimmed = query.trim()
  const excludedKey = [...excludedIds].sort().join('|')
  const searchKey = JSON.stringify([
    trimmed,
    projectId,
    allProjects,
    excludedKey,
    retry,
  ])

  useEffect(() => {
    if (trimmed.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setSearch({
        key: searchKey,
        result: { options: [], status: 'searching' },
      })
      void issuesClient
        .search(
          { q: trimmed, ...(projectId && !allProjects ? { projectId } : {}) },
          controller.signal
        )
        .then((result) => {
          if (controller.signal.aborted) return
          if (result.error) {
            setSearch({
              key: searchKey,
              result: { options: [], status: 'failed' },
            })
            return
          }
          const excluded = new Set(excludedKey ? excludedKey.split('|') : [])
          setSearch({
            key: searchKey,
            result: {
              options: (result.data ?? [])
                .filter((item) => !excluded.has(item.id))
                .slice(0, 8)
                .map((item) => ({
                  id: item.id,
                  identifier: item.identifier,
                  title: item.title,
                  stateCategory: item.state?.category ?? 'todo',
                  stateName: item.state?.name ?? item.status,
                  projectKey: item.projectKey,
                })),
              status: 'ready',
            },
          })
        })
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [trimmed, projectId, allProjects, excludedKey, retry, searchKey])

  return trimmed.length >= 2 && search.key === searchKey
    ? search.result
    : NO_SEARCH
}

function WorkItemCombobox({
  projectId,
  excludedIds,
  onSelect,
  onEscape,
}: {
  projectId: string | null
  excludedIds: readonly string[]
  onSelect: (item: WorkItemOption) => void
  onEscape: () => void
}) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [allProjects, setAllProjects] = useState(false)
  const [retry, setRetry] = useState(0)
  const [activeIndex, setActiveIndex] = useState(0)
  const search = useWorkItemSearch({
    query,
    projectId,
    allProjects,
    excludedIds,
    retry,
  })
  const expanded = query.trim().length >= 2

  const activeOptionIndex = Math.max(
    0,
    Math.min(activeIndex, search.options.length - 1)
  )

  function choose(item: WorkItemOption) {
    onSelect(item)
    setQuery('')
    inputRef.current?.focus()
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (expanded) setQuery('')
      else onEscape()
      return
    }
    if (event.key === 'ArrowDown' && search.options.length) {
      event.preventDefault()
      setActiveIndex(Math.min(activeOptionIndex + 1, search.options.length - 1))
    } else if (event.key === 'ArrowUp' && search.options.length) {
      event.preventDefault()
      setActiveIndex(Math.max(0, activeOptionIndex - 1))
    } else if (event.key === 'Home' && search.options.length) {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End' && search.options.length) {
      event.preventDefault()
      setActiveIndex(search.options.length - 1)
    } else if (event.key === 'Enter' && search.options[activeOptionIndex]) {
      event.preventDefault()
      choose(search.options[activeOptionIndex]!)
    }
  }

  return (
    <div className="relative min-w-0 flex-1">
      <Input
        ref={inputRef}
        autoFocus
        role="combobox"
        aria-label="Search work items"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={
          expanded && search.options[activeOptionIndex]
            ? `${listId}-option-${activeOptionIndex}`
            : undefined
        }
        aria-autocomplete="list"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setActiveIndex(0)
        }}
        onKeyDown={onKeyDown}
        placeholder="Search work items…"
        className="h-8 min-w-0 text-xs"
      />
      {expanded ? (
        <div className="bg-popover absolute top-full right-0 left-0 z-30 mt-1 overflow-hidden rounded-md border shadow-md">
          <div
            id={listId}
            role="listbox"
            aria-label="Matching work items"
            className="876-scroll max-h-44 overflow-y-auto p-1"
          >
            {search.status === 'searching' ? (
              <div
                className="text-muted-foreground flex h-9 items-center gap-2 px-2 text-xs"
                aria-live="polite"
              >
                <span className="bg-muted h-3 w-3 animate-pulse rounded-full" />{' '}
                Searching…
              </div>
            ) : null}
            {search.status === 'failed' ? (
              <div
                className="flex items-center justify-between gap-2 px-2 py-2 text-xs"
                role="status"
              >
                <span className="text-destructive">
                  Couldn&apos;t search. Try again.
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Retry
                </Button>
              </div>
            ) : null}
            {search.status === 'ready' && search.options.length === 0 ? (
              <p className="text-muted-foreground px-2 py-2 text-xs">
                No matching work items.
              </p>
            ) : null}
            {search.options.map((item, index) => (
              <button
                key={item.id}
                id={`${listId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeOptionIndex}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(item)}
                className={`flex min-h-9 w-full min-w-0 items-center gap-2 rounded px-2 text-left text-xs ${index === activeOptionIndex ? 'bg-muted' : 'hover:bg-muted/60'}`}
              >
                <span
                  aria-hidden="true"
                  className={`size-2 shrink-0 rounded-full ${stateDotClass(item.stateCategory ?? 'todo')}`}
                />
                <span className="font-mono">{item.identifier}</span>
                <span className="min-w-0 flex-1 truncate">{item.title}</span>
                {allProjects && item.projectKey ? (
                  <Badge
                    variant="outline"
                    className="px-1 py-0 text-[0.625rem]"
                  >
                    {item.projectKey}
                  </Badge>
                ) : null}
              </button>
            ))}
          </div>
          <label className="text-muted-foreground flex items-center gap-2 border-t px-2 py-1.5 text-xs">
            <input
              type="checkbox"
              checked={allProjects}
              onChange={(event) => setAllProjects(event.target.checked)}
            />
            All projects
          </label>
        </div>
      ) : null}
    </div>
  )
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
    'Duplicates',
    'Duplicated by',
  ]
    .map((name) => ({
      name,
      links: relationRows.filter((link) => relationGroup(link) === name),
    }))
    .filter((group) => group.links.length > 0)

  return (
    <>
      <RailSection
        title="Relationships"
        summary={relationRows.length ? String(relationRows.length) : 'None'}
        defaultOpen={relations.length > 0}
      >
        <div className="space-y-2">
          {error ? (
            <p role="alert" className="text-destructive text-xs">
              {error}
            </p>
          ) : null}
          {groups.length ? (
            groups.map((group) => (
              <div key={group.name} className="space-y-1.5">
                <h4 className="text-muted-foreground mt-3 text-xs font-medium first:mt-0">
                  {group.name}
                </h4>
                {group.links.map((link) => (
                  <IssueRefRow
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
            <p className="text-muted-foreground text-xs">
              Nothing linked yet. Add a blocker, duplicate or related issue.
            </p>
          )}
          {canEdit ? (
            relationOpen ? (
              <div id={relationBoxId} className="flex items-center gap-2 pt-1">
                <NativeSelect
                  aria-label="Relationship type"
                  value={relationChoice}
                  onChange={(event) =>
                    setRelationChoice(event.target.value as RelationChoice)
                  }
                  className="h-8 w-28 shrink-0 text-xs"
                >
                  <option value="relates-to">Relates to</option>
                  <option value="blocks">Blocks</option>
                  <option value="blocked-by">Is blocked by</option>
                  <option value="duplicates">Duplicates</option>
                </NativeSelect>
                <WorkItemCombobox
                  projectId={projectId}
                  excludedIds={relationIds}
                  onSelect={(item) => void addRelation(item)}
                  onEscape={() => setRelationOpen(false)}
                />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Close add relationship"
                  onClick={() => setRelationOpen(false)}
                >
                  ×
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRelationOpen(true)}
                className="text-info h-8 px-1"
              >
                ＋ Add relationship
              </Button>
            )
          ) : null}
        </div>
      </RailSection>

      <RailSection
        title="Dependencies"
        summary={
          waitingCount ? (
            <span className="text-warning">Waiting on {waitingCount}</span>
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
            <p role="alert" className="text-destructive text-xs">
              {error}
            </p>
          ) : null}
          {!dependencyRows.length ? (
            <p className="text-muted-foreground text-xs">
              No dependencies. Add what must finish first, or what waits on
              this.
            </p>
          ) : (
            <div className="relative ml-[7px] space-y-1 border-l-2 border-[var(--876-surface-border)] pl-4">
              {predecessors.length ? (
                <p className="text-muted-foreground text-xs font-medium">
                  Waits on
                </p>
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
              <div className="bg-muted relative flex min-h-8 items-center gap-2 rounded-md px-2 text-xs">
                <span
                  aria-label={`This issue, ${issueStateCategory}`}
                  title={`This issue, ${issueStateCategory}`}
                  className="bg-primary absolute top-1/2 -left-[22px] size-3.5 -translate-y-1/2 rounded-full"
                />
                <span className="font-medium">This issue</span>
                <span className="text-muted-foreground font-mono">
                  {issueRef}
                </span>
              </div>
              {successors.length ? (
                <p className="text-muted-foreground pt-1 text-xs font-medium">
                  Unblocks
                </p>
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
                <NativeSelect
                  aria-label="Dependency direction"
                  value={dependencyRole}
                  onChange={(event) =>
                    setDependencyRole(
                      event.target.value as 'predecessor' | 'successor'
                    )
                  }
                  className="h-8 w-28 shrink-0 text-xs"
                >
                  <option value="predecessor">Waits on</option>
                  <option value="successor">Unblocks</option>
                </NativeSelect>
                <WorkItemCombobox
                  projectId={projectId}
                  excludedIds={dependencyIds}
                  onSelect={(item) => void addDependency(item)}
                  onEscape={() => setDependencyOpen(false)}
                />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Close add dependency"
                  onClick={() => setDependencyOpen(false)}
                >
                  ×
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDependencyOpen(true)}
                className="text-info h-8 px-1"
              >
                ＋ Add dependency
              </Button>
            )
          ) : null}
        </div>
      </RailSection>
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
      <span
        aria-label={
          waiting
            ? `${link.item.stateName ?? link.item.stateCategory}, waiting`
            : (link.item.stateName ?? link.item.stateCategory)
        }
        title={
          waiting
            ? `${link.item.stateName ?? link.item.stateCategory}, waiting`
            : (link.item.stateName ?? link.item.stateCategory)
        }
        className={`absolute top-1/2 -left-[22px] size-3 -translate-y-1/2 rounded-full border-2 border-[var(--876-surface)] ${stateDotClass(link.item.stateCategory ?? 'todo', waiting)}`}
      />
      <Link
        href={`/issues/${encodeURIComponent(link.item.identifier)}`}
        className="text-info shrink-0 font-mono text-xs hover:underline"
      >
        {link.item.identifier}
      </Link>
      <Link
        href={`/issues/${encodeURIComponent(link.item.identifier)}`}
        title={link.item.title}
        className="min-w-0 flex-1 truncate text-[0.8125rem] hover:underline"
      >
        {link.item.title}
      </Link>
      {canEdit ? (
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                title={dependencyTooltip(link.type, link.lagMinutes)}
                aria-label={`${dependencyTooltip(link.type, link.lagMinutes)} for ${link.item.identifier}`}
                className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 font-mono text-[0.6875rem]"
              />
            }
          >
            {label}
          </PopoverTrigger>
          <PopoverContent className="w-64 gap-3 p-3">
            <label className="grid gap-1 text-xs">
              Type
              <NativeSelect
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
              </NativeSelect>
            </label>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
              <label className="grid gap-1 text-xs">
                Lag
                <Input
                  type="number"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
              <NativeSelect
                aria-label="Lag unit"
                value={unit}
                onChange={(event) => setUnit(event.target.value as typeof unit)}
              >
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
              </NativeSelect>
              <NativeSelect
                aria-label="Lag direction"
                value={String(sign)}
                onChange={(event) =>
                  setSign(Number(event.target.value) as -1 | 1)
                }
              >
                <option value="1">+ lag</option>
                <option value="-1">− lead</option>
              </NativeSelect>
            </div>
            <div className="flex justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive"
                disabled={pending}
                onClick={() => onRemove(link)}
              >
                Remove dependency
              </Button>
              <Button
                type="button"
                variant="info"
                size="sm"
                disabled={pending || !Number.isFinite(displayAmount)}
                onClick={() =>
                  onSave(link, { type, lagMinutes: Math.round(displayAmount) })
                }
              >
                Save
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      ) : (
        <span
          title={dependencyTooltip(link.type, link.lagMinutes)}
          className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 font-mono text-[0.6875rem]"
        >
          {label}
        </span>
      )}
    </div>
  )
}
