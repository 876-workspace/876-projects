'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  useSavedViews,
  useViewPreferences,
  type PinnedViewPreference,
  type SavedViewsApi,
} from '@/lib/views/saved-view-hooks'
import {
  LIST_VIEW_NAME_MAX,
  SavedViewConflictError,
  type ListView,
  type ListViewVisibility,
  type UpdateListView,
} from '@876/projects/list-views'
import { MAX_PINNED_VIEWS } from '@876/projects/preferences'
import {
  applyViewStateToSearchParams,
  combineViewFilters,
  buildCollectionQuery,
  decodeViewState,
  DYNAMIC_USER_VALUE,
  getDefaultColumns,
  isViewGroup,
  parseViewRef,
  resolveSystemView,
  resolveViewSort,
  withResourceViewFields,
  type ResourceViewField,
  type ResourceViewsDefinition,
  type SystemViewDefinition,
  type ViewDefinition,
  type ViewDensity,
  type ViewDisplay,
  type ViewGroup,
  type ViewLayout,
  type ViewRef,
  type ViewSort,
  type ViewUrlState,
} from '@876/projects/views'

import { expandRecordCollectionParams } from '../lib/collection-state'
import type { ViewPreferenceSaver } from '../components/use-view-heading'
import type { ViewMenuItem } from '../lib/view-menu'
import { normalizeDefinitionForCompare, pruneFilterGroup } from './filter-utils'

const CURSOR_PARAMS = ['starting_after', 'ending_before'] as const

type ColumnDisplay = Pick<ViewDisplay, 'columnWidths' | 'pinnedColumns'>
const EMPTY_WIDTHS: Record<string, number> = {}

export type SavedViewsClientApi = SavedViewsApi
export type { PinnedViewPreference }

export type ViewEditorState = {
  mode: 'create' | 'edit'
  name: string
  visibility: ListViewVisibility
  /** On a project's list, where a new view goes. */
  scope?: 'project' | 'workspace'
  /** What the editor opened with, to tell whether anything changed. */
  initial: { name: string; visibility: ListViewVisibility }
}

/** One pinned view, shown as a tab under the heading. */
export interface PinnedViewTabItem {
  ref: string
  label: string
  href: string
  count?: number
}

/** One view in the Add view picker. */
export interface AddViewPickerItem {
  ref: string
  label: string
  description?: string
  count?: number
}

export interface GroupCountItem {
  value: string | boolean | null
  count: number
}

export interface UseResourceViewOptions {
  resource: ResourceViewsDefinition
  /** The saved views and preferences key, such as `projects.issues`. */
  resourceKey: string
  /** The person's favourites, default and pins; the resource's when left out. */
  preferenceKey?: string
  /** The list of one project: a new view may belong to it or the workspace. */
  projectId?: string
  basePath: string
  initialPreference: PinnedViewPreference
  savePreference: ViewPreferenceSaver
  initialSavedViews?: readonly ListView[]
  preferencesAvailable?: boolean
  savedViewsApi: SavedViewsClientApi
  loadFields?: () => Promise<readonly ResourceViewField[] | null>
  loadSystemCounts?: (views: string[]) => Promise<Record<string, number> | null>
  loadCurrentCount?: (params: {
    view: string
    filter?: ViewGroup
    q?: string
  }) => Promise<number | null>
  loadGroupCounts?: (params: {
    view: string
    filter?: ViewGroup
    groupBy: string
    q?: string
  }) => Promise<readonly GroupCountItem[] | null>
  /** Searches the records a relation field can name, one page at a time. */
  loadFieldOptions?: (
    params: RelationOptionsParams
  ) => Promise<RelationOptionsPage | null>
  onNotify?: (message: string, variant?: 'info' | 'error') => void
}

/** One search of a relation field's options. */
export interface RelationOptionsParams {
  field: string
  q?: string
  /** Opaque cursor from the previous page. */
  cursor?: string
  /** Names these records instead of searching. */
  ids?: readonly string[]
}

/** One page of relation options. */
export interface RelationOptionsPage {
  options: readonly { value: string; label: string }[]
  nextCursor: string | null
}

export interface ResourceViewController {
  /** The resource with this organization's own fields and options. */
  resource: ResourceViewsDefinition
  resourceKey: string
  basePath: string
  /** Active view ref (`system:<id>` or `saved:<id>`). */
  activeViewRef: ViewRef
  /** A requested view confirmed unavailable, separate from the personal default. */
  unavailableViewRef: string | null
  /** Active system view definition, when a system view is selected. */
  activeSystemView: SystemViewDefinition | null
  /** Active saved view record, when a saved view is selected. */
  activeSavedView: ListView | null
  /** Current view's description, if any. */
  activeDescription: string | undefined
  /** True when the caller can directly edit/save/delete the active view. */
  canEditActiveView: boolean
  /** The reference executed by the owning API. */
  apiView: string
  isModified: boolean
  editor: { kind: 'idle' | 'filtering' | 'editing' | 'forking' }
  filterDraft: ViewGroup | undefined
  /** Filter tree to send to the owning API. */
  apiFilter: ViewGroup | undefined
  /** Filter tree shown in the chips and right-hand Filters side panel. */
  activeFilter: ViewGroup | undefined
  /** An explicit URL sort override; saved sort is resolved by the owner. */
  apiSort: ViewSort | undefined
  /** Effective sort rules shown in the Sort toolbar and summary. */
  activeSort: ViewSort
  /** Effective visible column ids in display order. */
  activeColumns: string[]
  columnWidths: Record<string, number>
  pinnedColumns: string[]
  /** Effective group-by field id, or null. */
  activeGroupBy: string | null
  /** Active table density. */
  density: ViewDensity
  /** Active wrap-text display state. */
  wrapText: boolean
  /** How the rows are drawn, for a list with more than one layout. */
  layout: ViewLayout
  /** Collapsed group keys in the current display state. */
  collapsedGroups: string[]
  /** True when filter, sort, columns, group, density, or wrapText differ from the selected view. */
  hasUnsavedChanges: boolean
  displayChanged: boolean
  /** True when a non-default view, filter, or search is active (drives empty states). */
  isFiltered: boolean
  /** The person's favourites, default view and pins for this list. */
  preference: PinnedViewPreference
  preferencesPending: boolean
  restoringCollectionDraft: boolean
  defaultRefState: 'none' | 'valid' | 'stale'
  staleDefaultNotice: boolean
  dismissStaleDefaultNotice: () => void
  /** Management actions: they act on any view, not only the selected one. */
  manage: {
    toggleFavourite: (ref: string) => Promise<void>
    setDefault: (ref: string) => Promise<void>
    clearDefault: () => Promise<void>
    togglePin: (ref: string) => Promise<void>
    updateView: (
      id: string,
      patch: Omit<UpdateListView, 'expectedRevision'>
    ) => Promise<void>
    duplicateView: (ref: string) => Promise<void>
    deleteView: (id: string) => Promise<void>
  }
  /** Standard views for the view menu, with counts. */
  standardViews: readonly ViewMenuItem[]
  /** Saved views for the view menu. */
  savedViewItems: readonly ViewMenuItem[]
  /** URL state that did not decode; the page falls back to the default view. */
  urlErrors: readonly { param: string; message: string }[]
  /** The selected saved view's definition no longer validates. */
  needsRepair: boolean
  setNeedsRepair: (value: boolean) => void
  /** A save lost to a newer revision; Reload fetches the current view. */
  conflict: boolean
  reloadAfterConflict: () => void
  /** Pinned view tabs; empty until the person pins one. */
  pinnedTabs: readonly PinnedViewTabItem[]
  /** Add view picker columns. */
  pickerColumns: {
    standard: readonly AddViewPickerItem[]
    createdByMe: readonly AddViewPickerItem[]
    sharedWithMe: readonly AddViewPickerItem[]
  }
  /** Counts per system view ref (`system:<id>` -> count). */
  systemCounts: Readonly<Record<string, number>>
  /** Total record count matching the active view, filters, and search. */
  currentCount: number | null
  /** Per-group record counts from the server grouped counts call. */
  groupCounts: readonly GroupCountItem[]
  /** Saved views visible to the caller. */
  savedViews: readonly ListView[]
  /** Epoch ms when the list last finished loading. */
  loadedAt: number | null
  /** Monotonic counter bumped when the user clicks Refresh. */
  refreshVersion: number
  /** Counts again, after a change that may have moved records between views. */
  recount: () => void
  /** Searches a relation field's options; absent when the list has no relation field. */
  loadFieldOptions?: (
    params: RelationOptionsParams
  ) => Promise<RelationOptionsPage | null>
  /** Labels of the relation ids seen so far, by field and id. */
  relationLabels: Readonly<Record<string, Readonly<Record<string, string>>>>
  /** Pending flags. */
  pending: boolean
  /** UI overlay state. */
  filterPanelOpen: boolean
  /** `edit` opens on the active filter; `new` opens empty. */
  filterPanelMode: 'edit' | 'new'
  filterPanelRow: number[] | undefined
  filterPanelField: string | undefined
  openFilterPanel: (
    mode: 'edit' | 'new',
    row?: number[],
    field?: string
  ) => void
  closeFilterPanel: () => void
  /**
   * The list header's edit mode (D01): a new view, or the active saved view
   * being edited. Null outside edit mode.
   */
  viewEditor: ViewEditorState | null
  /** Starts a new view from the current filters, sort and group. */
  startCreatingView: () => void
  /** Edits the active saved view; only for views the API marks editable. */
  startEditingView: () => void
  setEditorName: (name: string) => void
  setEditorVisibility: (visibility: ListViewVisibility) => void
  setEditorScope: (scope: 'project' | 'workspace') => void
  /** Leaves edit mode and restores the filters and display from before it. */
  cancelEditing: () => void
  /** Creates or updates the view, then leaves edit mode on it. */
  saveEditor: () => Promise<void>
  /** A name is set and there is something to save. */
  editorCanSave: boolean
  hasUnpersistedDraft: boolean
  deleteDialogOpen: boolean
  setDeleteDialogOpen: (open: boolean) => void
  /** Actions. */
  setFilter: (
    filter: ViewGroup | undefined,
    options?: { clearQ?: boolean }
  ) => void
  setSort: (sort: ViewSort) => void
  setColumnSort: (fieldId: string, direction: 'asc' | 'desc') => void
  setColumns: (columns: string[]) => void
  setColumnWidths: (widths: Record<string, number>) => void
  toggleColumnPin: (columnId: string) => void
  setPinnedColumns: (columns: string[]) => void
  hideColumn: (columnId: string) => void
  setGroupBy: (fieldId: string | null) => void
  setDensity: (density: ViewDensity) => void
  toggleWrapText: () => void
  setLayout: (layout: ViewLayout) => void
  toggleGroupCollapse: (groupKey: string) => void
  resetDisplay: () => void
  discardChanges: () => void
  clearQuery: () => void
  clearAllFilters: () => void
  navigateToView: (ref: string) => void
  selectFromPinPicker: (ref: string) => Promise<void>
  unpinTab: (ref: string) => Promise<void>
  reorderPinnedTabs: (refs: readonly string[]) => Promise<void>
  saveActiveView: () => Promise<void>
  deleteActiveView: () => Promise<void>
  /** Copies a link to `ref` (with the current `q`) and reports it. */
  copyViewLink: (ref: string) => Promise<void>
  markLoaded: () => void
  triggerRefresh: () => void
}

export function useResourceView({
  resource: baseResource,
  resourceKey,
  preferenceKey = resourceKey,
  projectId,
  basePath,
  initialPreference,
  savePreference,
  initialSavedViews,
  preferencesAvailable = true,
  savedViewsApi,
  loadFields,
  loadSystemCounts,
  loadCurrentCount,
  loadGroupCounts,
  loadFieldOptions,
  onNotify,
}: UseResourceViewOptions): ResourceViewController {
  const router = useRouter()
  const searchParams = useSearchParams()
  const notifyRef = React.useRef(onNotify)
  React.useEffect(() => {
    notifyRef.current = onNotify
  })

  const [loadedFields, setLoadedFields] = React.useState<
    readonly ResourceViewField[]
  >([])
  const [systemCounts, setSystemCounts] = React.useState<
    Record<string, number>
  >({})
  const [currentCount, setCurrentCount] = React.useState<number | null>(null)
  const [groupCounts, setGroupCounts] = React.useState<
    readonly GroupCountItem[]
  >([])
  const [loadedAt, setLoadedAt] = React.useState<number | null>(null)
  const [refreshVersion, setRefreshVersion] = React.useState(0)
  const [countVersion, setCountVersion] = React.useState(0)
  const recount = React.useCallback(
    () => setCountVersion((version) => version + 1),
    []
  )
  const [searchedLabels, setSearchedLabels] = React.useState<
    Record<string, Record<string, string>>
  >({})
  const learnLabels = React.useCallback(
    (field: string, labels: Record<string, string>) =>
      setSearchedLabels((current) => ({
        ...current,
        [field]: { ...current[field], ...labels },
      })),
    []
  )
  // Every page of options teaches the chips and the summary their labels.
  const searchFieldOptions = React.useMemo(
    () =>
      loadFieldOptions
        ? async (params: RelationOptionsParams) => {
            const page = await loadFieldOptions(params)
            if (page)
              learnLabels(
                params.field,
                Object.fromEntries(
                  page.options.map((option) => [option.value, option.label])
                )
              )
            return page
          }
        : undefined,
    [learnLabels, loadFieldOptions]
  )

  const [filterPanelOpen, setFilterPanelOpen] = React.useState(false)
  const [filterPanelRow, setFilterPanelRow] = React.useState<number[]>()
  const [filterPanelField, setFilterPanelField] = React.useState<string>()
  const [filterPanelMode, setFilterPanelMode] = React.useState<'edit' | 'new'>(
    'edit'
  )
  const [viewEditor, setViewEditor] = React.useState<ViewEditorState | null>(
    null
  )
  // The URL and local display from before edit mode, for Cancel.
  const editorRestore = React.useRef<{
    href: string
    columnDisplay: ColumnDisplay
    collapsedGroups: string[]
  } | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false)

  // Local display overrides; a saved filter clear is represented in the URL.
  const [collapsedGroups, setCollapsedGroups] = React.useState<string[]>([])
  const [columnDisplay, setColumnDisplay] = React.useState<ColumnDisplay>({})

  // Fields the resource does not declare (custom fields) join its registry.
  const effectiveResource = React.useMemo(() => {
    const extras = loadedFields.filter(
      (field) => !baseResource.fieldsById[field.id]
    )
    return extras.length > 0
      ? withResourceViewFields(baseResource, extras)
      : baseResource
  }, [baseResource, loadedFields])
  // Options of declared fields are for choosing only. They stay out of the
  // registry that validates, so a view that names an archived label still works.
  const namedResource = React.useMemo<ResourceViewsDefinition>(() => {
    const options = new Map(
      loadedFields.flatMap((field) =>
        field.options && baseResource.fieldsById[field.id]
          ? [[field.id, field.options] as const]
          : []
      )
    )
    if (options.size === 0) return effectiveResource
    const fields = effectiveResource.fields.map((field) =>
      options.has(field.id)
        ? { ...field, options: options.get(field.id) }
        : field
    )
    return {
      ...effectiveResource,
      fields,
      fieldsById: Object.fromEntries(fields.map((field) => [field.id, field])),
    }
  }, [baseResource, effectiveResource, loadedFields])

  const handlePreferenceError = React.useCallback(() => {
    notifyRef.current?.('Unable to save view preference.', 'error')
  }, [])
  const handleExternalChange = React.useCallback(() => {
    router.refresh()
  }, [router])

  const {
    preference,
    pending: prefPending,
    update: updatePreference,
  } = useViewPreferences({
    resource: preferencesAvailable ? preferenceKey : undefined,
    initial: initialPreference,
    save: savePreference,
    onError: handlePreferenceError,
    onExternalChange: handleExternalChange,
  })

  const lastError = React.useRef<unknown>(null)
  const [conflict, setConflict] = React.useState(false)
  const [needsRepair, setNeedsRepair] = React.useState(false)

  const handleSavedViewError = React.useCallback(
    (
      operation: 'list' | 'create' | 'update' | 'duplicate' | 'delete',
      error: unknown
    ) => {
      lastError.current = error
      if (error instanceof SavedViewConflictError) {
        setConflict(true)
        return
      }
      const messages: Record<typeof operation, string> = {
        list: 'Unable to load saved views.',
        create: 'Unable to save view.',
        update: 'Unable to update view.',
        duplicate: 'Unable to duplicate view.',
        delete: 'Unable to delete view.',
      }
      notifyRef.current?.(messages[operation], 'error')
    },
    []
  )

  const savedViewsState = useSavedViews({
    resource: resourceKey,
    initial: initialSavedViews,
    api: savedViewsApi,
    onError: handleSavedViewError,
  })

  const savedViews = savedViewsState.views
  const savedViewsById = React.useMemo(
    () => new Map(savedViews.map((view) => [view.id, view])),
    [savedViews]
  )

  // Load the organization's own fields and options once.
  React.useEffect(() => {
    if (!loadFields) return
    let active = true
    void loadFields().then((fields) => {
      if (active && fields) setLoadedFields(fields)
    })
    return () => {
      active = false
    }
  }, [loadFields])

  // Decode URL state against the effective resource.
  const rawSearch = searchParams.toString()
  const parentSearch = searchParams.has('ctx') ? rawSearch : null
  const [restoredDraft, setRestoredDraft] = React.useState<{
    from: string
    value: string
  }>()
  React.useEffect(() => {
    if (!parentSearch) return
    let storage: Storage | undefined
    try {
      storage = window.sessionStorage
    } catch {
      /* Optional. */
    }
    const expanded = expandRecordCollectionParams(
      new URLSearchParams(parentSearch),
      basePath,
      storage
    )
    if (expanded.missingDraft)
      notifyRef.current?.(
        'The filter in this link is no longer available. Showing the view without it.',
        'error'
      )
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRestoredDraft({ from: parentSearch, value: expanded.params.toString() })
  }, [basePath, parentSearch])
  const restoringCollectionDraft = Boolean(
    parentSearch &&
    new URLSearchParams(parentSearch).has('ctx') &&
    restoredDraft?.from !== parentSearch
  )
  const searchString =
    parentSearch === null
      ? rawSearch
      : restoredDraft?.from === parentSearch
        ? restoredDraft.value
        : parentSearch
  const decodedUrl = React.useMemo(
    () => decodeViewState(new URLSearchParams(searchString), effectiveResource),
    [searchString, effectiveResource]
  )
  const requestedState = React.useMemo<ViewUrlState>(() => {
    if (decodedUrl.state) return decodedUrl.state
    // Nothing else in an unreadable link runs, but the view it names still
    // heads the page.
    const view = new URLSearchParams(searchString).get('view') ?? undefined
    return decodeViewState({ view }, effectiveResource).state ?? {}
  }, [decodedUrl.state, searchString, effectiveResource])
  const q = React.useMemo(
    () => new URLSearchParams(searchString).get('q')?.trim() || undefined,
    [searchString]
  )

  // Resolve active view ref: URL -> personal default -> resource default.
  const isKnownRef = React.useCallback(
    (ref: string | null | undefined): ref is ViewRef => {
      if (!ref) return false
      const parsed = parseViewRef(ref)
      if (!parsed) return false
      if (parsed.kind === 'system') {
        return Boolean(resolveSystemView(effectiveResource, parsed.id))
      }
      return savedViewsById.has(parsed.id)
    },
    [effectiveResource, savedViewsById]
  )

  const defaultSystemRef = `system:${effectiveResource.defaultView}` as ViewRef
  const preferredRef = preference.defaultViewRef
  const validDefault = isKnownRef(preferredRef) ? preferredRef : null
  const defaultRefState = validDefault
    ? 'valid'
    : preferredRef &&
        preferencesAvailable &&
        (!preferredRef.startsWith('saved:') || savedViewsState.loaded)
      ? 'stale'
      : 'none'
  const [notice, setNotice] = React.useState<string | null>(null)
  const lastRecovered = React.useRef<{
    key: string
    snapshot: PinnedViewPreference
  } | null>(null)
  React.useEffect(() => {
    if (defaultRefState !== 'stale' || !preferredRef || prefPending) return
    const key = `${resourceKey}:${preferredRef}`
    if (
      lastRecovered.current?.key === key &&
      lastRecovered.current.snapshot === initialPreference
    )
      return
    lastRecovered.current = { key, snapshot: initialPreference }
    // Keep the notice visible after the optimistic clear removes the stale ref.
    setNotice(resourceKey)
    // Clear only the observed ref: another tab may already have chosen a new one.
    void updatePreference('clear-default', preferredRef)
  }, [
    defaultRefState,
    preferredRef,
    prefPending,
    resourceKey,
    initialPreference,
    updatePreference,
  ])
  const dismissStaleDefaultNotice = React.useCallback(() => setNotice(null), [])

  const requestRef = new URLSearchParams(searchString).get('view')
  const requestedRefKind = requestRef ? parseViewRef(requestRef) : null
  const unavailableViewRef =
    requestRef &&
    (!requestedRefKind ||
      requestedRefKind.kind === 'system' ||
      savedViewsState.loaded) &&
    !isKnownRef(requestRef)
      ? requestRef
      : null
  // A missing view's draft belongs to that view. Never apply it to a fallback.
  const urlState = React.useMemo(
    () => (unavailableViewRef ? {} : requestedState),
    [unavailableViewRef, requestedState]
  )
  const activeViewRef: ViewRef =
    urlState.view ?? validDefault ?? defaultSystemRef

  const parsedActive = parseViewRef(activeViewRef)
  const activeSystemView =
    parsedActive?.kind === 'system'
      ? (resolveSystemView(effectiveResource, parsedActive.id) ?? null)
      : null
  const activeSavedView =
    parsedActive?.kind === 'saved'
      ? (savedViewsById.get(parsedActive.id) ?? null)
      : null

  const baseDefinition: ViewDefinition = React.useMemo(
    () => activeSavedView?.definition ?? activeSystemView?.definition ?? {},
    [activeSavedView, activeSystemView]
  )

  // Reset view-local display state when switching views.
  const [prevViewRef, setPrevViewRef] = React.useState<string>(activeViewRef)
  if (prevViewRef !== activeViewRef) {
    setPrevViewRef(activeViewRef)
    setViewEditor(null)
    setConflict(false)
    setColumnDisplay({})
    setCollapsedGroups([...(baseDefinition.display?.collapsedGroups ?? [])])
  }

  // Sync display state on first mount for initial saved/system view.
  React.useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setCollapsedGroups([...(baseDefinition.display?.collapsedGroups ?? [])])
    /* eslint-enable react-hooks/set-state-in-effect */
    // Only run when activeViewRef changes or saved view definition refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeViewRef, activeSavedView?.updatedAt])

  const defaultColumns = React.useMemo(
    () => getDefaultColumns(effectiveResource),
    [effectiveResource]
  )

  // A URL override is the complete draft for saved views, including explicit
  // clear. System views only expose their additional, editable conditions.
  const activeFilter = urlState.filter ?? activeSavedView?.definition.filter

  // Names of records the filter mentions but no search has shown yet.
  const askedForLabels = React.useRef(new Set<string>())
  React.useEffect(() => {
    if (!searchFieldOptions || !activeFilter) return
    const missing = new Map<string, string[]>()
    const collect = (group: ViewGroup) => {
      for (const node of group.conditions) {
        if (isViewGroup(node)) {
          collect(node)
          continue
        }
        if (
          !effectiveResource.fieldsById[node.field]?.record ||
          node.value === undefined ||
          node.value === DYNAMIC_USER_VALUE
        )
          continue
        for (const id of [node.value].flat().map(String)) {
          const key = `${node.field}:${id}`
          if (askedForLabels.current.has(key)) continue
          askedForLabels.current.add(key)
          missing.set(node.field, [...(missing.get(node.field) ?? []), id])
        }
      }
    }
    collect(activeFilter)
    for (const [field, ids] of missing) {
      void searchFieldOptions({ field, ids }).then((page) => {
        // A deleted or hidden record has no name to show.
        const named = new Set(page?.options.map((option) => option.value))
        if (page)
          learnLabels(
            field,
            Object.fromEntries(
              ids
                .filter((id) => !named.has(id))
                .map((id) => [id, 'Unavailable'])
            )
          )
      })
    }
  }, [activeFilter, effectiveResource, learnLabels, searchFieldOptions])

  const inheritedSort = resolveViewSort(
    effectiveResource,
    undefined,
    baseDefinition.sort,
    activeSavedView
      ? effectiveResource.systemViewsById[effectiveResource.defaultView]
          ?.definition.sort
      : undefined
  )
  const activeSort: ViewSort = React.useMemo(
    () => urlState.sort ?? inheritedSort ?? [],
    [urlState.sort, inheritedSort]
  )
  const storedSort = urlState.sort ?? baseDefinition.sort

  const activeColumns: string[] =
    urlState.columns ?? baseDefinition.columns ?? defaultColumns
  const defaultPinnedColumns = React.useMemo(
    () => defaultColumns.slice(0, 1),
    [defaultColumns]
  )
  const basePinnedColumns =
    baseDefinition.display?.pinnedColumns ?? defaultPinnedColumns
  const pinnedColumns = columnDisplay.pinnedColumns ?? basePinnedColumns
  const columnWidths =
    columnDisplay.columnWidths ??
    baseDefinition.display?.columnWidths ??
    EMPTY_WIDTHS

  const activeGroupBy: string | null =
    urlState.group !== undefined
      ? urlState.group
      : (baseDefinition.display?.groupBy ?? null)
  const density =
    urlState.density ?? baseDefinition.display?.density ?? 'comfortable'
  const wrapText =
    urlState.wrapText ?? baseDefinition.display?.wrapText ?? false
  const baseLayout =
    baseDefinition.display?.layout &&
    effectiveResource.layoutSet.has(baseDefinition.display.layout)
      ? baseDefinition.display.layout
      : (effectiveResource.layouts[0] ?? 'table')
  const layout = urlState.layout ?? baseLayout

  const apiView = activeViewRef
  const apiFilter = urlState.filter
  const filterDraft =
    activeSavedView || filterPanelMode === 'edit' ? activeFilter : undefined
  const editor: ResourceViewController['editor'] = {
    kind: !filterPanelOpen
      ? 'idle'
      : !activeSavedView
        ? 'filtering'
        : filterPanelMode === 'edit' && activeSavedView.canEdit
          ? 'editing'
          : 'forking',
  }

  // A repair notice belongs to one view and filter; changing either clears it.
  const repairKey = `${activeViewRef}|${JSON.stringify(activeFilter ?? null)}`
  const [prevRepairKey, setPrevRepairKey] = React.useState(repairKey)
  if (prevRepairKey !== repairKey) {
    setPrevRepairKey(repairKey)
    if (needsRepair) setNeedsRepair(false)
  }

  const effectiveFilterForSave = activeSavedView
    ? pruneFilterGroup(activeFilter)
    : pruneFilterGroup(
        combineViewFilters(activeSystemView?.definition.filter, urlState.filter)
      )

  const currentDefinition: ViewDefinition = React.useMemo(
    () => ({
      ...(effectiveFilterForSave ? { filter: effectiveFilterForSave } : {}),
      ...(storedSort !== undefined ? { sort: storedSort } : {}),
      columns: activeColumns,
      display: {
        ...baseDefinition.display,
        density,
        layout,
        groupBy: activeGroupBy,
        collapsedGroups,
        wrapText,
        ...columnDisplay,
      },
    }),
    [
      effectiveFilterForSave,
      storedSort,
      activeColumns,
      density,
      baseDefinition.display,
      layout,
      activeGroupBy,
      collapsedGroups,
      wrapText,
      columnDisplay,
    ]
  )

  const hasUnsavedChanges = React.useMemo(() => {
    const expectedBase: ViewDefinition = activeSavedView
      ? activeSavedView.definition
      : {
          ...baseDefinition,
          // System views compare against their own filter (urlFilter is overlay).
          filter: activeSystemView?.definition.filter,
        }
    return (
      normalizeDefinitionForCompare(
        { ...currentDefinition, sort: activeSort },
        defaultColumns
      ) !==
      normalizeDefinitionForCompare(
        {
          ...expectedBase,
          sort: inheritedSort,
          display: { ...expectedBase.display, layout: baseLayout },
        },
        defaultColumns
      )
    )
  }, [
    activeSavedView,
    activeSystemView,
    baseDefinition,
    baseLayout,
    currentDefinition,
    defaultColumns,
    inheritedSort,
    activeSort,
  ])

  const editorChanged = Boolean(
    viewEditor &&
    (viewEditor.mode === 'create' ||
      viewEditor.name.trim() !== viewEditor.initial.name ||
      viewEditor.visibility !== viewEditor.initial.visibility ||
      hasUnsavedChanges)
  )
  const hasUnpersistedDraft =
    Boolean(viewEditor?.name.trim() && editorChanged) ||
    Boolean(
      activeSavedView &&
      hasUnsavedChanges &&
      (JSON.stringify(pinnedColumns) !== JSON.stringify(basePinnedColumns) ||
        JSON.stringify(columnWidths) !==
          JSON.stringify(
            baseDefinition.display?.columnWidths ?? EMPTY_WIDTHS
          ) ||
        JSON.stringify(collapsedGroups) !==
          JSON.stringify(baseDefinition.display?.collapsedGroups ?? []))
    )

  const displayChanged =
    normalizeDefinitionForCompare(
      { ...currentDefinition, filter: undefined, sort: activeSort },
      defaultColumns
    ) !==
    normalizeDefinitionForCompare(
      {
        ...baseDefinition,
        filter: undefined,
        sort: inheritedSort,
        display: { ...baseDefinition.display, layout: baseLayout },
      },
      defaultColumns
    )

  const isFiltered = Boolean(
    q ||
    (activeFilter && activeFilter.conditions.length > 0) ||
    activeViewRef !== defaultSystemRef
  )

  // Load system view counts for the heading & tabs.
  const systemViewRefsKey = React.useMemo(
    () =>
      effectiveResource.systemViews
        .map((view) => `system:${view.id}`)
        .join(','),
    [effectiveResource.systemViews]
  )

  React.useEffect(() => {
    if (!loadSystemCounts || !effectiveResource.capabilities.counts) return
    let active = true
    const refs = systemViewRefsKey.split(',').filter(Boolean)
    void loadSystemCounts(refs).then((counts) => {
      if (active && counts) setSystemCounts(counts)
    })
    return () => {
      active = false
    }
  }, [
    loadSystemCounts,
    effectiveResource.capabilities.counts,
    systemViewRefsKey,
    refreshVersion,
    countVersion,
  ])

  // Load current view count (and group counts when grouped).
  const apiFilterKey = React.useMemo(
    () => JSON.stringify(apiFilter ?? null),
    [apiFilter]
  )

  React.useEffect(() => {
    if (
      !effectiveResource.capabilities.counts ||
      decodedUrl.errors.length ||
      restoringCollectionDraft
    )
      return
    let active = true

    const query = buildCollectionQuery({ apiView, apiFilter, activeGroupBy }, q)
    if (activeGroupBy && loadGroupCounts) {
      void loadGroupCounts({
        ...query,
        groupBy: activeGroupBy,
      }).then((items) => {
        if (!active || !items) return
        setGroupCounts(items)
        setCurrentCount(items.reduce((sum, item) => sum + item.count, 0))
      })
      return () => {
        active = false
      }
    }

    // Clearing stale group counts belongs with the fetch this effect starts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGroupCounts([])
    if (
      !activeSavedView &&
      !apiFilter &&
      !q &&
      systemCounts[activeViewRef] !== undefined
    ) {
      setCurrentCount(systemCounts[activeViewRef]!)
      return
    }

    if (loadCurrentCount) {
      void loadCurrentCount(query).then((count) => {
        if (active && count !== null) setCurrentCount(count)
      })
    }

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    effectiveResource.capabilities.counts,
    decodedUrl.errors.length,
    restoringCollectionDraft,
    apiView,
    apiFilterKey,
    activeGroupBy,
    activeSavedView,
    activeViewRef,
    q,
    loadCurrentCount,
    loadGroupCounts,
    refreshVersion,
    countVersion,
    systemCounts,
  ])

  const writeUrl = React.useCallback(
    (
      nextState: ViewUrlState,
      options?: { push?: boolean; clearQ?: boolean }
    ) => {
      const currentParams = new URLSearchParams(searchString)
      for (const cursor of CURSOR_PARAMS) currentParams.delete(cursor)
      if (options?.clearQ) currentParams.delete('q')
      const nextParams = applyViewStateToSearchParams(currentParams, nextState)
      const query = nextParams.toString()
      const href = query ? `${basePath}?${query}` : basePath
      const nav = options?.push
        ? (router.push ?? router.replace)
        : (router.replace ?? router.push)
      nav?.(href, { scroll: false })
    },
    [basePath, router, searchString]
  )

  const currentUrlOverrideState = React.useCallback(
    (): ViewUrlState => ({
      ...(urlState.view ? { view: urlState.view } : {}),
      ...(urlState.filter ? { filter: urlState.filter } : {}),
      ...(urlState.sort ? { sort: urlState.sort } : {}),
      ...(urlState.columns ? { columns: urlState.columns } : {}),
      ...(urlState.group !== undefined ? { group: urlState.group } : {}),
      ...(urlState.density ? { density: urlState.density } : {}),
      ...(urlState.wrapText !== undefined
        ? { wrapText: urlState.wrapText }
        : {}),
      ...(urlState.layout ? { layout: urlState.layout } : {}),
    }),
    [urlState]
  )

  const setFilter = React.useCallback(
    (next: ViewGroup | undefined, options?: { clearQ?: boolean }) => {
      const pruned = pruneFilterGroup(next)
      const savedFilter = pruneFilterGroup(activeSavedView?.definition.filter)
      const match = JSON.stringify(pruned) === JSON.stringify(savedFilter)
      const filter = activeSavedView
        ? match
          ? undefined
          : (pruned ?? { logic: 'and' as const, conditions: [] })
        : pruned
      writeUrl(
        { ...currentUrlOverrideState(), view: activeViewRef, filter },
        options
      )
    },
    [activeSavedView, activeViewRef, currentUrlOverrideState, writeUrl]
  )

  const setSort = React.useCallback(
    (next: ViewSort) => {
      writeUrl({
        ...currentUrlOverrideState(),
        sort:
          JSON.stringify(next) === JSON.stringify(inheritedSort ?? [])
            ? undefined
            : next,
      })
    },
    [inheritedSort, currentUrlOverrideState, writeUrl]
  )

  const setColumnSort = React.useCallback(
    (fieldId: string, direction: 'asc' | 'desc') => {
      if (!effectiveResource.sortableSet.has(fieldId)) return
      setSort([{ field: fieldId, direction }])
    },
    [effectiveResource.sortableSet, setSort]
  )

  const setColumns = React.useCallback(
    (next: string[]) => {
      if (next.length === 0) return
      const matchesBase =
        next.length === (baseDefinition.columns ?? defaultColumns).length &&
        next.every(
          (id, idx) => (baseDefinition.columns ?? defaultColumns)[idx] === id
        )
      writeUrl({
        ...currentUrlOverrideState(),
        columns: matchesBase ? undefined : next,
      })
    },
    [baseDefinition.columns, currentUrlOverrideState, defaultColumns, writeUrl]
  )

  const hideColumn = React.useCallback(
    (columnId: string) => {
      const col = effectiveResource.columnsById[columnId]
      if (!col || col.hideable === false) return
      const next = activeColumns.filter((id) => id !== columnId)
      if (next.length > 0) setColumns(next)
    },
    [activeColumns, effectiveResource.columnsById, setColumns]
  )

  const setColumnWidths = React.useCallback(
    (widths: Record<string, number>) => {
      setColumnDisplay((previous) => ({ ...previous, columnWidths: widths }))
    },
    []
  )

  const toggleColumnPin = React.useCallback(
    (columnId: string) => {
      if (!Object.hasOwn(effectiveResource.columnsById, columnId)) return
      setColumnDisplay((previous) => {
        const pinned = previous.pinnedColumns ?? basePinnedColumns
        return {
          ...previous,
          pinnedColumns: pinned.includes(columnId)
            ? pinned.filter((id) => id !== columnId)
            : [...pinned, columnId],
        }
      })
    },
    [basePinnedColumns, effectiveResource.columnsById]
  )

  const setPinnedColumns = React.useCallback((columns: string[]) => {
    setColumnDisplay((previous) => ({ ...previous, pinnedColumns: columns }))
  }, [])

  const setGroupBy = React.useCallback(
    (fieldId: string | null) => {
      writeUrl({
        ...currentUrlOverrideState(),
        group:
          fieldId === (baseDefinition.display?.groupBy ?? null)
            ? undefined
            : fieldId,
      })
    },
    [baseDefinition.display?.groupBy, currentUrlOverrideState, writeUrl]
  )

  const setDensity = React.useCallback(
    (next: ViewDensity) => {
      writeUrl({
        ...currentUrlOverrideState(),
        density:
          next === (baseDefinition.display?.density ?? 'comfortable')
            ? undefined
            : next,
      })
    },
    [baseDefinition.display?.density, currentUrlOverrideState, writeUrl]
  )
  const toggleWrapText = React.useCallback(() => {
    const next = !wrapText
    writeUrl({
      ...currentUrlOverrideState(),
      wrapText:
        next === (baseDefinition.display?.wrapText ?? false) ? undefined : next,
    })
  }, [
    baseDefinition.display?.wrapText,
    currentUrlOverrideState,
    wrapText,
    writeUrl,
  ])

  const setLayout = React.useCallback(
    (next: ViewLayout) => {
      writeUrl({
        ...currentUrlOverrideState(),
        layout: next === baseLayout ? undefined : next,
      })
    },
    [baseLayout, currentUrlOverrideState, writeUrl]
  )

  const toggleGroupCollapse = React.useCallback((groupKey: string) => {
    setCollapsedGroups((prev) =>
      prev.includes(groupKey)
        ? prev.filter((item) => item !== groupKey)
        : [...prev, groupKey]
    )
  }, [])

  const discardChanges = React.useCallback(() => {
    setFilterPanelOpen(false)
    setColumnDisplay({})
    setCollapsedGroups([...(baseDefinition.display?.collapsedGroups ?? [])])
    writeUrl(urlState.view ? { view: urlState.view } : {}, { clearQ: true })
  }, [baseDefinition.display, urlState.view, writeUrl])

  const resetDisplay = React.useCallback(() => {
    setColumnDisplay({})
    setCollapsedGroups([...(baseDefinition.display?.collapsedGroups ?? [])])
    writeUrl({
      ...currentUrlOverrideState(),
      columns: undefined,
      sort: undefined,
      group: undefined,
      density: undefined,
      wrapText: undefined,
      layout: undefined,
    })
  }, [baseDefinition.display, currentUrlOverrideState, writeUrl])

  const clearQuery = React.useCallback(() => {
    writeUrl(currentUrlOverrideState(), { clearQ: true })
  }, [currentUrlOverrideState, writeUrl])

  const clearAllFilters = React.useCallback(() => {
    writeUrl({}, { clearQ: true })
  }, [writeUrl])

  const navigateToView = React.useCallback(
    (ref: string) => {
      if (ref === activeViewRef) return
      if (
        hasUnpersistedDraft &&
        !window.confirm(
          'Leave this view without saving changes that are not in the link?'
        )
      )
        return
      writeUrl({ view: ref as ViewRef }, { push: true })
    },
    [activeViewRef, hasUnpersistedDraft, writeUrl]
  )

  // Pins are the person's own; with none, no tabs show.
  const displayedPinnedRefs = React.useMemo(
    () => preference.pinnedViewRefs.filter((ref) => isKnownRef(ref)),
    [preference.pinnedViewRefs, isKnownRef]
  )

  const selectFromPinPicker = React.useCallback(
    async (ref: string) => {
      if (
        !displayedPinnedRefs.includes(ref) &&
        displayedPinnedRefs.length < MAX_PINNED_VIEWS
      ) {
        await updatePreference('pin', ref)
      }
      navigateToView(ref)
    },
    [displayedPinnedRefs, updatePreference, navigateToView]
  )

  const unpinTab = React.useCallback(
    async (ref: string) => {
      await updatePreference('unpin', ref)
    },
    [updatePreference]
  )

  const reorderPinnedTabs = React.useCallback(
    async (refs: readonly string[]) => {
      await updatePreference('reorder-pins', undefined, refs)
    },
    [updatePreference]
  )

  const standardViews = React.useMemo<ViewMenuItem[]>(
    () =>
      effectiveResource.systemViews.map((view) => {
        const ref = `system:${view.id}` as const
        return {
          ref,
          label: view.label,
          headingLabel: view.headingLabel,
          count: systemCounts[ref],
          ...(view.placement === 'footer'
            ? { placement: 'footer' as const, icon: view.icon }
            : {}),
        }
      }),
    [effectiveResource.systemViews, systemCounts]
  )

  const savedViewItems = React.useMemo<ViewMenuItem[]>(
    () =>
      savedViews.map((view) => ({
        ref: `saved:${view.id}` as const,
        label: view.name,
        headingLabel: view.name,
        owned: view.owned,
        canEdit: view.canEdit,
      })),
    [savedViews]
  )

  const hrefForView = React.useCallback(
    (ref: string) => {
      const params = new URLSearchParams(searchParams.toString())
      for (const cursor of CURSOR_PARAMS) params.delete(cursor)
      params.delete('filter')
      params.delete('sort')
      params.delete('columns')
      params.delete('group')
      params.delete('density')
      params.delete('wrapText')
      params.delete('layout')
      params.set('view', ref)
      const query = params.toString()
      return query ? `${basePath}?${query}` : basePath
    },
    [basePath, searchParams]
  )

  const pinnedTabs = React.useMemo<PinnedViewTabItem[]>(() => {
    const items: PinnedViewTabItem[] = []
    for (const ref of displayedPinnedRefs) {
      const parsed = parseViewRef(ref)
      if (!parsed) continue
      if (parsed.kind === 'system') {
        const sys = resolveSystemView(effectiveResource, parsed.id)
        if (!sys) continue
        items.push({
          ref,
          label: sys.label,
          href: hrefForView(ref),
          count: systemCounts[ref],
        })
      } else {
        const saved = savedViewsById.get(parsed.id)
        if (!saved) continue
        items.push({
          ref,
          label: saved.name,
          href: hrefForView(ref),
        })
      }
    }
    return items
  }, [
    displayedPinnedRefs,
    effectiveResource,
    hrefForView,
    systemCounts,
    savedViewsById,
  ])

  const pickerColumns = React.useMemo(
    () => ({
      standard: effectiveResource.systemViews.map((view) => {
        const ref = `system:${view.id}`
        return {
          ref,
          label: view.label,
          description: view.description,
          count: systemCounts[ref],
        }
      }),
      createdByMe: savedViews
        .filter((view) => view.owned)
        .map((view) => ({
          ref: `saved:${view.id}`,
          label: view.name,
          description: view.description || undefined,
        })),
      sharedWithMe: savedViews
        .filter((view) => !view.owned)
        .map((view) => ({
          ref: `saved:${view.id}`,
          label: view.name,
          description: view.description || undefined,
        })),
    }),
    [effectiveResource.systemViews, systemCounts, savedViews]
  )

  const saveActiveView = React.useCallback(async () => {
    if (!activeSavedView || !activeSavedView.canEdit) return
    const updated = await savedViewsState.update(activeSavedView.id, {
      definition: currentDefinition,
    })
    if (updated) {
      setColumnDisplay((previous) =>
        previous === columnDisplay ? {} : previous
      )
      writeUrl({ view: `saved:${updated.id}` as ViewRef })
      notifyRef.current?.('View saved', 'info')
    }
  }, [
    activeSavedView,
    columnDisplay,
    currentDefinition,
    savedViewsState,
    writeUrl,
  ])

  const deleteActiveView = React.useCallback(async () => {
    if (!activeSavedView || !activeSavedView.canEdit) return
    lastError.current = null
    await savedViewsState.remove(activeSavedView.id)
    if (lastError.current === null) {
      setDeleteDialogOpen(false)
      // Without a `view` parameter the page opens on the person's default view.
      writeUrl({}, { push: true })
      notifyRef.current?.('View deleted', 'info')
    }
  }, [activeSavedView, savedViewsState, writeUrl])

  const copyViewLink = React.useCallback(
    async (ref: string) => {
      if (typeof window === 'undefined' || !navigator.clipboard?.writeText) {
        return
      }
      try {
        await navigator.clipboard.writeText(
          new URL(hrefForView(ref), window.location.origin).toString()
        )
        notifyRef.current?.('Link copied', 'info')
      } catch {
        notifyRef.current?.('Unable to copy link.', 'error')
      }
    },
    [hrefForView]
  )

  const markLoaded = React.useCallback(() => {
    setLoadedAt(Date.now())
  }, [])

  const triggerRefresh = React.useCallback(() => {
    setRefreshVersion((prev) => prev + 1)
    router.refresh()
  }, [router])

  const openFilterPanel = React.useCallback(
    (mode: 'edit' | 'new', row?: number[], field?: string) => {
      setFilterPanelMode(mode)
      setFilterPanelRow(row)
      setFilterPanelField(field)
      setFilterPanelOpen(true)
    },
    []
  )
  const closeFilterPanel = React.useCallback(
    () => setFilterPanelOpen(false),
    []
  )

  const startEditor = React.useCallback(
    (mode: 'create' | 'edit') => {
      const editing = mode === 'edit' ? activeSavedView : null
      if (mode === 'edit' && !editing?.canEdit) return
      editorRestore.current = {
        href:
          typeof window === 'undefined'
            ? ''
            : `${window.location.pathname}${window.location.search}`,
        columnDisplay,
        collapsedGroups,
      }
      const initial = {
        name: editing?.name ?? '',
        visibility: editing?.visibility ?? ('private' as const),
      }
      setViewEditor({
        mode,
        ...initial,
        ...(mode === 'create' && projectId
          ? { scope: 'project' as const }
          : {}),
        initial,
      })
    },
    [activeSavedView, columnDisplay, collapsedGroups, projectId]
  )
  const startCreatingView = React.useCallback(
    () => startEditor('create'),
    [startEditor]
  )
  const startEditingView = React.useCallback(
    () => startEditor('edit'),
    [startEditor]
  )
  const setEditorName = React.useCallback((name: string) => {
    setViewEditor((current) => (current ? { ...current, name } : current))
  }, [])
  const setEditorVisibility = React.useCallback(
    (visibility: ListViewVisibility) => {
      setViewEditor((current) =>
        current ? { ...current, visibility } : current
      )
    },
    []
  )
  const setEditorScope = React.useCallback((scope: 'project' | 'workspace') => {
    setViewEditor((current) => (current ? { ...current, scope } : current))
  }, [])
  const cancelEditing = React.useCallback(() => {
    const restore = editorRestore.current
    editorRestore.current = null
    setFilterPanelOpen(false)
    setViewEditor(null)
    if (!restore) return
    setColumnDisplay(restore.columnDisplay)
    setCollapsedGroups(restore.collapsedGroups)
    if (
      restore.href &&
      typeof window !== 'undefined' &&
      restore.href !== `${window.location.pathname}${window.location.search}`
    )
      router.replace(restore.href, { scroll: false })
  }, [router])

  const editorCanSave = Boolean(
    viewEditor &&
    viewEditor.name.trim() &&
    viewEditor.name.trim().length <= LIST_VIEW_NAME_MAX &&
    editorChanged &&
    !savedViewsState.pending
  )

  const saveEditor = React.useCallback(async () => {
    if (!viewEditor || !editorCanSave) return
    const name = viewEditor.name.trim()
    const { visibility } = viewEditor
    lastError.current = null
    if (viewEditor.mode === 'create') {
      const created = await savedViewsState.create({
        resource: resourceKey,
        ...(projectId && viewEditor.scope !== 'workspace' ? { projectId } : {}),
        name,
        definition: currentDefinition,
        visibility,
      })
      if (!created || lastError.current !== null) return
      editorRestore.current = null
      setViewEditor(null)
      setFilterPanelOpen(false)
      setConflict(false)
      setColumnDisplay({})
      writeUrl({ view: `saved:${created.id}` as ViewRef }, { push: true })
      notifyRef.current?.('View saved', 'info')
      return
    }
    if (!activeSavedView?.canEdit) return
    const updated = await savedViewsState.update(activeSavedView.id, {
      definition: currentDefinition,
      ...(name !== activeSavedView.name ? { name } : {}),
      ...(visibility !== activeSavedView.visibility ? { visibility } : {}),
    })
    if (!updated || lastError.current !== null) return
    editorRestore.current = null
    setViewEditor(null)
    setFilterPanelOpen(false)
    setColumnDisplay({})
    writeUrl({ view: `saved:${updated.id}` as ViewRef })
    notifyRef.current?.('View saved', 'info')
  }, [
    viewEditor,
    editorCanSave,
    savedViewsState,
    resourceKey,
    projectId,
    currentDefinition,
    activeSavedView,
    writeUrl,
  ])

  const manage = React.useMemo<ResourceViewController['manage']>(
    () => ({
      toggleFavourite: async (ref) => {
        await updatePreference(
          preference.favoriteViewRefs.includes(ref) ? 'unfavorite' : 'favorite',
          ref
        )
      },
      setDefault: async (ref) => {
        await updatePreference('set-default', ref)
      },
      clearDefault: async () => {
        await updatePreference('clear-default')
      },
      togglePin: async (ref) => {
        await updatePreference(
          preference.pinnedViewRefs.includes(ref) ? 'unpin' : 'pin',
          ref
        )
      },
      updateView: async (id, patch) => {
        lastError.current = null
        await savedViewsState.update(id, patch)
        if (lastError.current !== null) throw lastError.current
      },
      duplicateView: async (ref) => {
        const parsed = parseViewRef(ref)
        if (!parsed) return
        if (parsed.kind === 'saved') {
          await savedViewsState.duplicate(parsed.id)
          return
        }
        const system = resolveSystemView(effectiveResource, parsed.id)
        if (!system) return
        await savedViewsState.create({
          resource: resourceKey,
          ...(projectId ? { projectId } : {}),
          name: `${system.label} copy`.slice(0, LIST_VIEW_NAME_MAX),
          description: system.description,
          definition: system.definition,
        })
      },
      deleteView: async (id) => {
        await savedViewsState.remove(id)
      },
    }),
    [
      updatePreference,
      preference,
      savedViewsState,
      effectiveResource,
      resourceKey,
      projectId,
    ]
  )

  const reloadAfterConflict = React.useCallback(() => {
    setConflict(false)
    discardChanges()
    void savedViewsState.refresh()
    router.refresh()
  }, [discardChanges, router, savedViewsState])

  return {
    resource: namedResource,
    resourceKey,
    basePath,
    activeViewRef,
    unavailableViewRef,
    activeSystemView,
    activeSavedView,
    activeDescription:
      activeSavedView?.description ||
      activeSystemView?.description ||
      undefined,
    canEditActiveView: Boolean(activeSavedView?.canEdit),
    apiView,
    isModified: Boolean(activeSavedView && hasUnsavedChanges),
    editor,
    filterDraft,
    apiFilter,
    apiSort: urlState.sort,
    activeFilter,
    activeSort,
    activeColumns,
    columnWidths,
    pinnedColumns,
    activeGroupBy,
    density,
    wrapText,
    layout,
    collapsedGroups,
    hasUnsavedChanges,
    displayChanged,
    isFiltered,
    preference,
    preferencesPending: prefPending,
    restoringCollectionDraft,
    defaultRefState,
    staleDefaultNotice: notice === resourceKey,
    dismissStaleDefaultNotice,
    manage,
    standardViews,
    savedViewItems,
    urlErrors: decodedUrl.errors,
    needsRepair: needsRepair || decodedUrl.errors.length > 0,
    setNeedsRepair,
    conflict,
    reloadAfterConflict,
    pinnedTabs,
    pickerColumns,
    systemCounts,
    currentCount,
    groupCounts,
    savedViews,
    loadedAt,
    refreshVersion,
    loadFieldOptions: searchFieldOptions,
    relationLabels: searchedLabels,
    pending: prefPending || savedViewsState.pending,
    filterPanelOpen,
    filterPanelMode,
    filterPanelRow,
    filterPanelField,
    openFilterPanel,
    closeFilterPanel,
    viewEditor,
    startCreatingView,
    startEditingView,
    setEditorName,
    setEditorVisibility,
    setEditorScope,
    cancelEditing,
    saveEditor,
    editorCanSave,
    hasUnpersistedDraft,
    deleteDialogOpen,
    setDeleteDialogOpen,
    setFilter,
    setSort,
    setColumnSort,
    setColumns,
    setColumnWidths,
    toggleColumnPin,
    setPinnedColumns,
    hideColumn,
    setGroupBy,
    setDensity,
    toggleWrapText,
    setLayout,
    toggleGroupCollapse,
    resetDisplay,
    discardChanges,
    clearQuery,
    clearAllFilters,
    navigateToView,
    selectFromPinPicker,
    unpinTab,
    reorderPinnedTabs,
    saveActiveView,
    deleteActiveView,
    copyViewLink,
    markLoaded,
    recount,
    triggerRefresh,
  }
}
