'use client'

import * as React from 'react'
import Link from 'next/link'
import type { ListView, UpdateListView } from '@876/projects/list-views'
import type { ResourceViewsDefinition } from '@876/projects/views'

import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Duplicate,
  Globe,
  Lock,
  MoreHorizontalIcon,
  Pencil,
  Pin,
  SearchIcon,
  Star,
  Trash,
} from '@/components/ui/icons'
import type { PinnedViewPreference } from '@/components/ui/views/use-resource-view'
import { cn } from '@/lib/utils'
import { Badge } from '@/design-system/primitives/badge'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { Input } from '@/design-system/forms/input'
import { PageChrome } from '@/design-system/adaptive/shell/page-chrome'
import { PageTitle } from '@/design-system/layout/page'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { DeleteViewDialog, SaveViewDialog } from './save-view-dialog'
import { RegularOnly } from '@/design-system/adaptive/environment/size-class-gate'

export interface ManageViewsProps {
  resource: ResourceViewsDefinition
  basePath: string
  savedViews: readonly ListView[]
  preference: PinnedViewPreference
  pending?: boolean
  onToggleFavorite: (ref: string) => Promise<void> | void
  onSetDefault: (ref: string) => Promise<void> | void
  onClearDefault: () => Promise<void> | void
  onUpdateView: (
    id: string,
    input: Omit<UpdateListView, 'expectedRevision'>
  ) => Promise<void> | void
  /** Pins or unpins a view as a tab under the toolbar. */
  onTogglePin: (ref: string) => Promise<void> | void
  onDuplicateView: (ref: string) => Promise<void> | void
  onDeleteView: (id: string) => Promise<void> | void
}

type SortKey = 'name' | 'owner' | 'access' | 'starredBy' | 'starred'
type SortDir = 'asc' | 'desc'
type OwnerFilter = 'anyone' | 'me'

interface ManagedRow {
  ref: string
  kind: 'system' | 'saved'
  saved?: ListView
  name: string
  description: string
  ownerLabel: string
  isMine: boolean
  accessRank: number
  accessKind: 'private' | 'everyone'
  accessLabel: string
  starredBy: number | null
  isStarred: boolean
  isDefault: boolean
  isPinned: boolean
  canEdit: boolean
}

/**
 * Jira-style Manage views page table: search + Owner filter (Anyone, Me) above
 * a sortable table (Name, Owner, Access, Starred by, Starred) with per-row •••
 * menus showing only the actions the user may take.
 */
export function ManageViews({
  resource,
  basePath,
  savedViews,
  preference,
  pending = false,
  onToggleFavorite,
  onSetDefault,
  onClearDefault,
  onUpdateView,
  onTogglePin,
  onDuplicateView,
  onDeleteView,
}: ManageViewsProps) {
  const [search, setSearch] = React.useState('')
  const [ownerFilter, setOwnerFilter] = React.useState<OwnerFilter>('anyone')
  const [sortKey, setSortKey] = React.useState<SortKey>('name')
  const [sortDir, setSortDir] = React.useState<SortDir>('asc')
  const [editingView, setEditingView] = React.useState<ListView | null>(null)
  const [deletingView, setDeletingView] = React.useState<ListView | null>(null)
  const [editError, setEditError] = React.useState<string | null>(null)
  const [editMode, setEditMode] = React.useState<'edit' | 'rename'>('edit')

  const favoriteSet = React.useMemo(
    () => new Set(preference.favoriteViewRefs),
    [preference.favoriteViewRefs]
  )

  const pinnedSet = React.useMemo(
    () => new Set(preference.pinnedViewRefs),
    [preference.pinnedViewRefs]
  )

  const allRows = React.useMemo<ManagedRow[]>(() => {
    const systemRows: ManagedRow[] = resource.systemViews.map((view) => {
      const ref = `system:${view.id}`
      return {
        ref,
        kind: 'system',
        name: view.label,
        description: view.description,
        ownerLabel: 'Standard',
        isMine: false,
        accessRank: 2,
        accessKind: 'everyone',
        accessLabel: 'Everyone',
        starredBy: null,
        isStarred: favoriteSet.has(ref),
        isDefault: preference.defaultViewRef === ref,
        isPinned: pinnedSet.has(ref),
        canEdit: false,
      }
    })

    const savedRows: ManagedRow[] = savedViews.map((view) => {
      const ref = `saved:${view.id}`
      const isMine = view.owned
      const isPrivate = view.visibility === 'private'

      return {
        ref,
        kind: 'saved',
        saved: view,
        name: view.name,
        description: view.description,
        ownerLabel: view.ownerName ?? (isMine ? 'Me' : 'Former member'),
        isMine,
        accessRank: isPrivate ? 0 : 2,
        accessKind: isPrivate ? 'private' : 'everyone',
        accessLabel: isPrivate ? 'Private' : 'Everyone',
        starredBy: view.favoriteCount,
        isStarred: favoriteSet.has(ref),
        isDefault: preference.defaultViewRef === ref,
        isPinned: pinnedSet.has(ref),
        canEdit: view.canEdit,
      }
    })

    return [...systemRows, ...savedRows]
  }, [
    resource.systemViews,
    savedViews,
    favoriteSet,
    pinnedSet,
    preference.defaultViewRef,
  ])

  const filteredRows = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    const visible = allRows.filter((row) => {
      if (ownerFilter === 'me' && !row.isMine) return false
      if (!q) return true
      return (
        row.name.toLowerCase().includes(q) ||
        row.description.toLowerCase().includes(q) ||
        row.ownerLabel.toLowerCase().includes(q) ||
        row.accessLabel.toLowerCase().includes(q)
      )
    })

    const factor = sortDir === 'asc' ? 1 : -1
    return [...visible].sort((a, b) => {
      switch (sortKey) {
        case 'name':
          return a.name.localeCompare(b.name) * factor
        case 'owner':
          return a.ownerLabel.localeCompare(b.ownerLabel) * factor
        case 'access':
          return (
            (a.accessRank - b.accessRank ||
              a.accessLabel.localeCompare(b.accessLabel)) * factor
          )
        case 'starredBy':
          return ((a.starredBy ?? -1) - (b.starredBy ?? -1)) * factor
        case 'starred':
          return (Number(a.isStarred) - Number(b.isStarred)) * factor
      }
    })
  }, [allRows, ownerFilter, search, sortKey, sortDir])

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function renderSortButton(key: SortKey, label: string) {
    const active = sortKey === key
    return (
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className="hover:text-fg inline-flex items-center gap-1 text-xs font-medium"
      >
        <span>{label}</span>
        {active ? (
          sortDir === 'desc' ? (
            <ChevronDown aria-hidden="true" className="size-3.5" />
          ) : (
            <ChevronUp aria-hidden="true" className="size-3.5" />
          )
        ) : (
          <ChevronsUpDown
            aria-hidden="true"
            className="text-fg-muted size-3.5 opacity-50"
          />
        )}
      </button>
    )
  }

  return (
    // The shell already insets the page from md, and the table runs from there.
    <div className="max-md:px-4 max-md:pt-5 max-md:pb-8 sm:max-md:px-6">
      <PageChrome
        config="pushed-page"
        back={{ href: basePath, label: resource.label }}
      />
      <RegularOnly>
        <div className="mb-4">
          <Link
            href={basePath}
            className="text-fg-muted hover:text-fg inline-flex items-center gap-1.5 text-sm transition-colors"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            <span>{resource.label}</span>
          </Link>
        </div>
      </RegularOnly>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle>{resource.label} views</PageTitle>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex max-w-sm min-w-52 flex-1 items-center">
          <SearchIcon
            aria-hidden="true"
            className="text-fg-muted pointer-events-none absolute left-2.5 size-4"
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search views…"
            aria-label="Search views"
            className="h-9 pl-8 text-sm"
          />
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="manage-views-owner-filter"
            className="text-fg-muted text-xs font-medium"
          >
            Owner
          </label>
          <select
            id="manage-views-owner-filter"
            aria-label="Filter by owner"
            value={ownerFilter}
            onChange={(event) =>
              setOwnerFilter(event.target.value as OwnerFilter)
            }
            className="border-line-strong bg-raised h-9 rounded-md border px-2.5 text-sm"
          >
            <option value="anyone">Anyone</option>
            <option value="me">Me</option>
          </select>
        </div>
      </div>

      <div
        data-list-surface=""
        className="bg-panel rounded-panel border-line overflow-hidden border"
      >
        <Table>
          <TableHeader className="">
            <TableRow>
              <TableHead className="px-5 py-3">
                {renderSortButton('name', 'Name')}
              </TableHead>
              <TableHead className="px-5 py-3">
                {renderSortButton('owner', 'Owner')}
              </TableHead>
              <TableHead className="px-5 py-3">
                {renderSortButton('access', 'Access')}
              </TableHead>
              <TableHead className="px-5 py-3 text-right">
                {renderSortButton('starredBy', 'Starred by')}
              </TableHead>
              <TableHead className="px-5 py-3 text-center">
                {renderSortButton('starred', 'Starred')}
              </TableHead>
              <TableHead className="w-12 px-3 py-3">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredRows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-fg-muted px-5 py-10 text-center text-sm"
                >
                  No matching views
                </TableCell>
              </TableRow>
            ) : (
              filteredRows.map((row) => (
                <TableRow key={row.ref}>
                  <TableCell className="px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`${basePath}?view=${encodeURIComponent(row.ref)}`}
                        className="text-accent-fg font-medium hover:underline"
                      >
                        {row.name}
                      </Link>
                      {row.isDefault ? (
                        <Badge variant="pill" className="text-[0.6875rem]">
                          Default
                        </Badge>
                      ) : null}
                    </div>
                    {row.description ? (
                      <p className="text-fg-muted mt-0.5 text-xs">
                        {row.description}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-fg-muted px-5 py-3.5">
                    {row.ownerLabel}
                  </TableCell>
                  <TableCell className="px-5 py-3.5">
                    <span className="text-fg-muted inline-flex items-center gap-1.5 text-xs">
                      {row.accessKind === 'private' ? (
                        <Lock
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                      ) : (
                        <Globe
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                      )}
                      <span>{row.accessLabel}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-fg-muted px-5 py-3.5 text-right tabular-nums">
                    {row.starredBy === null ? '—' : row.starredBy}
                  </TableCell>
                  <TableCell className="px-5 py-3.5 text-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={pending}
                      aria-pressed={row.isStarred}
                      aria-label={`${row.isStarred ? 'Remove' : 'Add'} ${row.name} ${row.isStarred ? 'from' : 'to'} favorites`}
                      onClick={() => void onToggleFavorite(row.ref)}
                      className="text-fg-muted hover:text-fg size-7"
                    >
                      <Star
                        aria-hidden="true"
                        className={cn(
                          'size-4',
                          row.isStarred
                            ? 'text-accent-fg fill-current'
                            : 'fill-none stroke-current'
                        )}
                      />
                    </Button>
                  </TableCell>
                  <TableCell className="px-3 py-3.5 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={`Actions for ${row.name}`}
                        className={cn(
                          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
                          'text-fg-muted hover:text-fg size-7'
                        )}
                      >
                        <MoreHorizontalIcon
                          aria-hidden="true"
                          className="size-4"
                        />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        {row.kind === 'saved' && row.canEdit && row.saved ? (
                          <>
                            <DropdownMenuItem
                              onClick={() => {
                                setEditError(null)
                                setEditMode('rename')
                                setEditingView(row.saved!)
                              }}
                            >
                              <Pencil aria-hidden="true" className="size-4" />
                              Rename
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setEditError(null)
                                setEditMode('edit')
                                setEditingView(row.saved!)
                              }}
                            >
                              <Globe aria-hidden="true" className="size-4" />
                              Edit sharing
                            </DropdownMenuItem>
                          </>
                        ) : null}
                        <DropdownMenuItem
                          onClick={() => void onDuplicateView(row.ref)}
                        >
                          <Duplicate aria-hidden="true" className="size-4" />
                          Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={pending}
                          onClick={() => void onTogglePin(row.ref)}
                        >
                          <Pin aria-hidden="true" className="size-4" />
                          {row.isPinned ? 'Unpin tab' : 'Pin as tab'}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={pending}
                          onClick={() =>
                            void (row.isDefault
                              ? onClearDefault()
                              : onSetDefault(row.ref))
                          }
                        >
                          <Star aria-hidden="true" className="size-4" />
                          {row.isDefault
                            ? 'Remove as my default'
                            : 'Set as my default'}
                        </DropdownMenuItem>
                        {row.kind === 'saved' && row.canEdit && row.saved ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setDeletingView(row.saved!)}
                            >
                              <Trash aria-hidden="true" className="size-4" />
                              Delete
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <SaveViewDialog
        open={editingView !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setEditingView(null)
        }}
        mode={editMode}
        initialValues={
          editingView
            ? {
                name: editingView.name,
                description: editingView.description,
                visibility: editingView.visibility,
              }
            : undefined
        }
        pending={pending}
        error={editError}
        onSubmit={async (values) => {
          if (!editingView) return
          try {
            await onUpdateView(
              editingView.id,
              editMode === 'rename'
                ? { name: values.name }
                : {
                    name: values.name,
                    description: values.description,
                    visibility: values.visibility,
                  }
            )
            setEditingView(null)
          } catch (err) {
            setEditError(
              err instanceof Error ? err.message : 'Unable to update view.'
            )
          }
        }}
      />

      <DeleteViewDialog
        open={deletingView !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingView(null)
        }}
        viewName={deletingView?.name ?? ''}
        pending={pending}
        onConfirm={async () => {
          if (!deletingView) return
          await onDeleteView(deletingView.id)
          setDeletingView(null)
        }}
      />
    </div>
  )
}
