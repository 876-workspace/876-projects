// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SavedViewConflictError, type ListView } from '@876/projects/list-views'
import { defineResourceViews, encodeFilterParam } from '@876/projects/views'

import { testCustomerViews } from './test-fixtures'
import { useResourceView } from './use-resource-view'
import { deriveHeadingState } from './view-heading-state'

const { router, searchParams } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  searchParams: new URLSearchParams(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/customers',
  useSearchParams: () => searchParams,
}))

const initialPreference = {
  defaultViewRef: null,
  favoriteViewRefs: [],
  pinnedViewRefs: [],
}
const savePreference = vi.fn()
const savedViewsApi = {
  list: vi.fn().mockResolvedValue([]),
  create: vi.fn(),
  update: vi.fn(),
  duplicate: vi.fn(),
  remove: vi.fn(),
}

function setup(
  initialSavedViews: readonly ListView[] | undefined = [],
  options: Partial<Parameters<typeof useResourceView>[0]> = {}
) {
  return renderHook(() =>
    useResourceView({
      resource: testCustomerViews,
      resourceKey: 'billing.customers',
      basePath: '/customers',
      initialPreference,
      initialSavedViews,
      savePreference,
      savedViewsApi,
      ...options,
    })
  )
}

describe('useResourceView column controls', () => {
  it('displays the resource default sort as the unchanged view order', () => {
    const resource = defineResourceViews({
      ...testCustomerViews,
      defaultSort: [{ field: 'name', direction: 'asc' }],
    })
    const { result } = setup([], { resource })
    expect(result.current.activeSort).toEqual([
      { field: 'name', direction: 'asc' },
    ])
    expect(result.current.displayChanged).toBe(false)
    expect(result.current.apiSort).toBeUndefined()
    act(() => result.current.setSort([]))
    expect(
      new URL(
        router.replace.mock.calls.at(-1)![0],
        'https://example.invalid'
      ).searchParams.get('sort')
    ).toBe('')
  })

  it('pins the first column by default and writes pin changes', () => {
    const { result } = setup()
    expect(result.current.pinnedColumns).toEqual(['name'])
    expect(result.current.displayChanged).toBe(false)

    act(() => result.current.toggleColumnPin('email'))
    expect(result.current.pinnedColumns).toEqual(['name', 'email'])
    expect(result.current.displayChanged).toBe(true)

    act(() => result.current.toggleColumnPin('email'))
    act(() => result.current.toggleColumnPin('name'))
    expect(result.current.pinnedColumns).toEqual([])
    expect(result.current.displayChanged).toBe(true)
  })

  it('writes column widths and reports the display as changed', () => {
    const { result } = setup()
    expect(result.current.columnWidths).toEqual({})

    act(() => result.current.setColumnWidths({ email: 240 }))
    expect(result.current.columnWidths).toEqual({ email: 240 })
    expect(result.current.displayChanged).toBe(true)

    act(() => result.current.setColumnWidths({}))
    expect(result.current.displayChanged).toBe(false)
  })

  it('opens the filter panel with a new row for the chosen field', () => {
    const { result } = setup()
    act(() => result.current.openFilterPanel('edit', undefined, 'email'))
    expect(result.current.filterPanelOpen).toBe(true)
    expect(result.current.filterPanelField).toBe('email')
  })
})

const savedFilter = {
  logic: 'and',
  conditions: [{ field: 'name', operator: 'contains', value: 'Kingston' }],
} satisfies NonNullable<ListView['definition']['filter']>
const savedView: ListView = {
  object: 'projects.list-view',
  id: 'sv_example',
  resourceKey: 'billing.customers',
  projectId: null,
  ownerUserId: 'user_1',
  ownerName: null,
  owned: true,
  name: 'Local customers',
  description: '',
  definition: { filter: savedFilter },
  visibility: 'private',
  canEdit: true,
  favoriteCount: 0,
  revision: 1,
  createdAt: 0,
  updatedAt: 0,
}
const ref = `saved:${savedView.id}`
function readLastNavigation() {
  const [url] = router.replace.mock.calls.at(-1)!
  const next = new URL(url, 'https://example.invalid').searchParams
  for (const key of [...searchParams.keys()]) searchParams.delete(key)
  next.forEach((value, key) => searchParams.set(key, value))
}

describe('saved view filter state', () => {
  beforeEach(() => {
    for (const key of [...searchParams.keys()]) searchParams.delete(key)
    searchParams.set('view', ref)
    router.replace.mockClear()
  })

  it('seeds the editor on edit and fork without submitting the stored definition', () => {
    const { result } = setup([savedView])
    expect(result.current.apiView).toBe(ref)
    expect(result.current.apiFilter).toBeUndefined()
    act(() => result.current.openFilterPanel('edit'))
    expect(result.current.editor.kind).toBe('editing')
    expect(result.current.filterDraft).toEqual(savedFilter)
    act(() => result.current.openFilterPanel('new'))
    expect(result.current.editor.kind).toBe('forking')
    expect(result.current.filterDraft).toEqual(savedFilter)
  })

  it('marks explicit clear as Modified, keeps the saved reference after reload, and discards back to the stored filter', () => {
    searchParams.set('q', 'old search')
    searchParams.set('cursor', 'old-page')
    const original = setup([savedView])
    act(() => original.result.current.setFilter(undefined, { clearQ: true }))
    readLastNavigation()
    expect(searchParams.get('q')).toBeNull()
    expect(searchParams.get('cursor')).toBeNull()
    original.unmount()

    const { result, rerender } = setup([savedView])
    expect(result.current.isModified).toBe(true)
    expect(result.current.apiView).toBe(ref)
    expect(result.current.apiFilter).toEqual({ logic: 'and', conditions: [] })
    act(() => result.current.openFilterPanel('edit'))
    expect(result.current.filterDraft).toEqual({ logic: 'and', conditions: [] })

    act(() => result.current.discardChanges())
    readLastNavigation()
    rerender()
    expect(result.current.activeFilter).toEqual(savedFilter)
    expect(result.current.isModified).toBe(false)
  })
})

describe('personal defaults', () => {
  beforeEach(() => {
    for (const key of [...searchParams.keys()]) searchParams.delete(key)
    vi.clearAllMocks()
    savePreference.mockReset().mockResolvedValue(initialPreference)
  })

  it('resolves explicit URL, personal default, then resource default in that order', () => {
    const preference = {
      ...initialPreference,
      defaultViewRef: 'saved:sv_example',
    }
    const { result, rerender } = setup([savedView], {
      initialPreference: preference,
    })
    expect(result.current.apiView).toBe('saved:sv_example')
    expect(result.current.defaultRefState).toBe('valid')
    searchParams.set('view', 'system:all')
    rerender()
    expect(result.current.apiView).toBe('system:all')
    searchParams.delete('view')
    const fallback = setup()
    expect(fallback.result.current.apiView).toBe('system:active')
  })

  it('waits until saved views load before clearing a stale default and shows one notice', async () => {
    let complete!: (value: ListView[]) => void
    const api = {
      ...savedViewsApi,
      list: vi.fn(
        () =>
          new Promise<ListView[]>((resolve) => {
            complete = resolve
          })
      ),
    }
    const preference = {
      ...initialPreference,
      defaultViewRef: 'saved:gone',
    }
    const { result, rerender } = setup([], {
      initialSavedViews: undefined,
      initialPreference: preference,
      savedViewsApi: api,
    })
    expect(result.current.apiView).toBe('system:active')
    expect(result.current.staleDefaultNotice).toBe(false)
    expect(savePreference).not.toHaveBeenCalled()
    await act(async () => complete([]))
    await waitFor(() => expect(result.current.staleDefaultNotice).toBe(true))
    expect(savePreference).toHaveBeenCalledExactlyOnceWith(
      'billing.customers',
      'clear-default',
      'saved:gone',
      undefined
    )
    expect(result.current.preference.defaultViewRef).toBeNull()
    act(() => result.current.dismissStaleDefaultNotice())
    rerender()
    expect(result.current.staleDefaultNotice).toBe(false)
    expect(savePreference).toHaveBeenCalledTimes(1)
  })
})

describe('heading editor', () => {
  beforeEach(() => {
    for (const key of [...searchParams.keys()]) searchParams.delete(key)
    vi.clearAllMocks()
  })

  it('falls back from an unavailable link without applying that view’s filter', () => {
    searchParams.set('view', 'saved:gone')
    searchParams.set('filter', encodeFilterParam(savedFilter))
    const { result } = setup()
    expect(result.current.unavailableViewRef).toBe('saved:gone')
    expect(result.current.apiView).toBe('system:active')
    expect(result.current.apiFilter).toBeUndefined()
  })

  it('creates a view from the header editor and switches to it', async () => {
    const notices = vi.fn()
    savedViewsApi.create.mockResolvedValue(savedView)
    const { result } = setup([], { onNotify: notices })
    act(() => result.current.startCreatingView())
    expect(result.current.viewEditor).toMatchObject({
      mode: 'create',
      name: '',
      visibility: 'private',
    })
    expect(result.current.editorCanSave).toBe(false)
    expect(result.current.hasUnpersistedDraft).toBe(false)
    act(() => result.current.setEditorName('  Local customers  '))
    expect(result.current.editorCanSave).toBe(true)
    expect(result.current.hasUnpersistedDraft).toBe(true)
    await act(async () => result.current.saveEditor())
    expect(savedViewsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Local customers',
        visibility: 'private',
      })
    )
    expect(result.current.viewEditor).toBeNull()
    expect(router.push).toHaveBeenCalledWith(
      expect.stringContaining('view=saved%3Asv_example'),
      { scroll: false }
    )
    expect(notices).toHaveBeenCalledWith('View saved', 'info')
  })

  it('edits the active view with its name prefilled and saves only what changed', async () => {
    searchParams.set('view', ref)
    const renamed = { ...savedView, name: 'Kingston customers', revision: 2 }
    savedViewsApi.update.mockResolvedValue(renamed)
    const { result } = setup([savedView])
    act(() => result.current.startEditingView())
    expect(result.current.viewEditor).toMatchObject({
      mode: 'edit',
      name: 'Local customers',
    })
    expect(result.current.editorCanSave).toBe(false)
    act(() => result.current.setEditorName('Kingston customers'))
    expect(result.current.editorCanSave).toBe(true)
    await act(async () => result.current.saveEditor())
    const [id, patch] = savedViewsApi.update.mock.calls[0]!
    expect(id).toBe('sv_example')
    expect(patch).toMatchObject({ name: 'Kingston customers' })
    expect(patch).not.toHaveProperty('visibility')
    expect(result.current.viewEditor).toBeNull()
  })

  it('does not edit a view the person cannot edit', () => {
    searchParams.set('view', ref)
    const { result } = setup([{ ...savedView, canEdit: false }])
    act(() => result.current.startEditingView())
    expect(result.current.viewEditor).toBeNull()
  })

  it('cancel leaves edit mode and restores the filters from before it', () => {
    window.history.replaceState(null, '', '/customers?view=system%3Aactive')
    const { result } = setup()
    act(() => result.current.startCreatingView())
    act(() => result.current.setFilter(savedFilter))
    readLastNavigation()
    window.history.replaceState(
      null,
      '',
      `/customers?${searchParams.toString()}`
    )
    act(() => result.current.cancelEditing())
    expect(result.current.viewEditor).toBeNull()
    expect(result.current.filterPanelOpen).toBe(false)
    expect(router.replace).toHaveBeenLastCalledWith(
      '/customers?view=system%3Aactive',
      { scroll: false }
    )
  })

  it('pushes a new view without warning when the prior draft is in the URL', () => {
    searchParams.set('view', ref)
    searchParams.set(
      'filter',
      encodeFilterParam({ logic: 'and', conditions: [] })
    )
    const { result } = setup([savedView])
    expect(result.current.isModified).toBe(true)
    expect(result.current.hasUnpersistedDraft).toBe(false)
    act(() => result.current.navigateToView('system:all'))
    expect(router.push).toHaveBeenCalledWith('/customers?view=system%3Aall', {
      scroll: false,
    })
    expect(router.replace).not.toHaveBeenCalled()
    expect(searchParams.get('filter')).not.toBeNull()
  })

  it('loads the latest saved definition and discards the conflicting override on request', async () => {
    searchParams.set('view', ref)
    const latest = {
      ...savedView,
      revision: 2,
      definition: { filter: savedFilter },
    }
    const api = {
      ...savedViewsApi,
      update: vi.fn().mockRejectedValue(new SavedViewConflictError(latest)),
      list: vi.fn().mockResolvedValue([latest]),
    }
    const { result, rerender } = setup([savedView], { savedViewsApi: api })
    act(() => result.current.setFilter(undefined))
    readLastNavigation()
    rerender()
    await act(async () => result.current.saveActiveView())
    expect(result.current.conflict).toBe(true)
    expect(result.current.isModified).toBe(true)
    await act(async () => result.current.reloadAfterConflict())
    readLastNavigation()
    rerender()
    expect(result.current.conflict).toBe(false)
    expect(result.current.activeSavedView?.revision).toBe(2)
    expect(result.current.activeFilter).toEqual(savedFilter)
    expect(result.current.isModified).toBe(false)
  })

  it('offers a lost edit two ways on, without the name editor', async () => {
    searchParams.set('view', ref)
    const latest = { ...savedView, name: 'Renamed elsewhere', revision: 2 }
    const api = {
      ...savedViewsApi,
      update: vi.fn().mockRejectedValue(new SavedViewConflictError(latest)),
    }
    const { result } = setup([savedView], { savedViewsApi: api })
    act(() => result.current.startEditingView())
    act(() => result.current.setEditorName('My new name'))
    await act(async () => result.current.saveEditor())
    expect(deriveHeadingState(result.current).commitActions).toEqual([
      'reload-latest',
      'save-as-new',
    ])
  })
})

describe('relation names', () => {
  const byOwner = (value: string[]) => ({
    logic: 'and' as const,
    conditions: [{ field: 'owner', operator: 'has-any' as const, value }],
  })
  const resource = defineResourceViews({
    ...testCustomerViews,
    fields: [
      ...testCustomerViews.fields,
      {
        id: 'owner',
        label: 'Owner',
        type: 'relation',
        filterable: true,
        group: 'Identity',
        record: 'person',
      },
      {
        id: 'tag',
        label: 'Tag',
        type: 'relation',
        filterable: true,
        group: 'Identity',
      },
    ],
  })

  beforeEach(() => {
    for (const key of [...searchParams.keys()]) searchParams.delete(key)
  })

  it('looks up the records a filter names, and says when one is gone', async () => {
    searchParams.set('filter', encodeFilterParam(byOwner(['u1', 'u2'])))
    const loadFieldOptions = vi.fn().mockResolvedValue({
      options: [{ value: 'u1', label: 'Rhea' }],
      nextCursor: null,
    })
    const { result } = setup([], { resource, loadFieldOptions })
    await waitFor(() =>
      expect(result.current.relationLabels.owner).toEqual({
        u1: 'Rhea',
        u2: 'Unavailable',
      })
    )
    expect(loadFieldOptions).toHaveBeenCalledExactlyOnceWith({
      field: 'owner',
      ids: ['u1', 'u2'],
    })
  })

  it('keeps a view that names an option no longer offered', async () => {
    searchParams.set(
      'filter',
      encodeFilterParam({
        logic: 'and',
        conditions: [
          { field: 'tag', operator: 'has-any', value: ['archived'] },
        ],
      })
    )
    const loadFields = async () => [
      {
        ...resource.fieldsById.tag!,
        options: [{ value: 'live', label: 'Live' }],
      },
    ]
    const { result } = setup([], { resource, loadFields })
    await waitFor(() =>
      expect(result.current.resource.fieldsById.tag?.options).toHaveLength(1)
    )
    expect(result.current.needsRepair).toBe(false)
  })
})
