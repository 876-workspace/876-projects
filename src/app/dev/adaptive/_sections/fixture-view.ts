'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { SavedViewConflictError, type ListView } from '@876/projects/list-views'
import {
  issueViews,
  viewDefinitionSchema,
  type ResourceViewField,
  type ViewGroup,
} from '@876/projects/views'

import {
  useResourceView,
  type RelationOptionsParams,
  type ResourceViewController,
  type UseResourceViewOptions,
} from '@/components/ui/views/use-resource-view'
import {
  withPins,
  type PinnedViewPreference,
  type SavedViewsApi,
  type ViewPreferenceAction,
} from '@/lib/views/saved-view-hooks'

export const GALLERY_PATH = '/dev/adaptive'

const PEOPLE = [
  { value: 'user_rhea', label: 'Rhea Grant' },
  { value: 'user_kemar', label: 'Kemar Bailey' },
  { value: 'user_tanya', label: 'Tanya Morrison' },
]
const PROJECTS = Array.from({ length: 24 }, (_, index) => ({
  value: `project_${index + 1}`,
  label: `Project ${index + 1}`,
}))
/** What the server adds: this organization's labels and a custom field. */
const FIELDS: ResourceViewField[] = [
  {
    ...issueViews.fieldsById.label!,
    options: [
      { value: 'label_bug', label: 'Bug' },
      { value: 'label_docs', label: 'Documentation' },
    ],
  },
  {
    id: 'customField.environment',
    label: 'Environment',
    type: 'text',
    filterable: true,
    group: 'Custom fields',
  },
]

const HIGH: ViewGroup = {
  logic: 'and',
  conditions: [
    { field: 'priority', operator: 'is-any-of', value: ['high', 'urgent'] },
  ],
}
function savedView(id: string, name: string, extra: Partial<ListView> = {}) {
  return {
    object: 'projects.list-view',
    id,
    resourceKey: issueViews.resource,
    projectId: null,
    ownerUserId: 'user_rhea',
    ownerName: 'Rhea Grant',
    owned: true,
    name,
    description: '',
    definition: { filter: HIGH },
    visibility: 'private',
    canEdit: true,
    favoriteCount: 1,
    revision: 1,
    createdAt: 1767225600,
    updatedAt: 1767225600,
    ...extra,
  } satisfies ListView
}

const SAVED_VIEWS: ListView[] = [
  savedView('mine', 'High priority this month'),
  savedView('shared', 'Release blockers', {
    ownerUserId: 'user_kemar',
    ownerName: 'Kemar Bailey',
    owned: false,
    canEdit: false,
    visibility: 'organization',
  }),
  savedView('contested', 'Changed by someone else', {
    visibility: 'organization',
  }),
]

const NO_VIEWS: ListView[] = []

/** Saved views kept in memory, so create, edit and delete work here. */
function createFixtureApi(): SavedViewsApi {
  let views = [...SAVED_VIEWS]
  let nextId = 1
  const find = (id: string) => {
    const view = views.find((item) => item.id === id)
    if (!view) throw new Error('This view no longer exists.')
    return view
  }
  const add = (view: ListView) => {
    views = [...views, view]
    return view
  }
  return {
    list: async () => views,
    create: async (input) =>
      add(
        savedView(`new_${nextId++}`, input.name, {
          definition: viewDefinitionSchema.parse(input.definition),
          visibility: input.visibility ?? 'private',
        })
      ),
    update: async (id, { expectedRevision, ...input }) => {
      const current = find(id)
      if (id === 'contested' && expectedRevision === 1) {
        const newer = { ...current, name: 'Renamed by Kemar', revision: 2 }
        views = views.map((item) => (item.id === id ? newer : item))
        throw new SavedViewConflictError(newer)
      }
      const next = { ...current, ...input, revision: expectedRevision + 1 }
      views = views.map((item) => (item.id === id ? next : item))
      return next
    },
    duplicate: async (id, input) => {
      const source = find(id)
      return add(
        savedView(`new_${nextId++}`, input?.name ?? `${source.name} (copy)`, {
          definition: source.definition,
        })
      )
    },
    remove: async (id) => {
      views = views.filter((item) => item.id !== id)
    },
  }
}

function createPreferences() {
  let preference: PinnedViewPreference = {
    defaultViewRef: null,
    favoriteViewRefs: ['saved:mine'],
    pinnedViewRefs: ['system:active', 'saved:mine'],
  }
  const without = (refs: string[], ref?: string) =>
    refs.filter((item) => item !== ref)
  return {
    initial: preference,
    save: async (
      _resource: string,
      operation: ViewPreferenceAction,
      ref?: string,
      refs?: readonly string[]
    ) => {
      const { favoriteViewRefs, pinnedViewRefs } = preference
      const patch: Partial<PinnedViewPreference> = {
        'set-default': { defaultViewRef: ref ?? null },
        'clear-default': { defaultViewRef: null },
        favorite: { favoriteViewRefs: [...favoriteViewRefs, ref ?? ''] },
        unfavorite: { favoriteViewRefs: without(favoriteViewRefs, ref) },
        pin: { pinnedViewRefs: [...pinnedViewRefs, ref ?? ''] },
        unpin: { pinnedViewRefs: without(pinnedViewRefs, ref) },
        'reorder-pins': { pinnedViewRefs: [...(refs ?? pinnedViewRefs)] },
      }[operation]
      preference = withPins({ ...preference, ...patch })
      return preference
    },
  }
}

const loadFields = async () => FIELDS

const loadSystemCounts = async (views: string[]) =>
  Object.fromEntries(views.map((ref, index) => [ref, 42 - index * 3]))

/** Pages of ten, as the server would answer them. */
async function loadFieldOptions(params: RelationOptionsParams) {
  const all = params.field === 'project' ? PROJECTS : PEOPLE
  const { ids, q = '', cursor } = params
  if (ids)
    return {
      options: all.filter((option) => ids.includes(option.value)),
      nextCursor: null,
    }
  const matches = all.filter((option) =>
    option.label.toLowerCase().includes(q.toLowerCase())
  )
  const start = cursor
    ? matches.findIndex((option) => option.value === cursor) + 1
    : 0
  const options = matches.slice(start, start + 10)
  return {
    options,
    nextCursor:
      matches.length > start + 10 ? (options.at(-1)?.value ?? null) : null,
  }
}

const onNotify = (message: string, variant?: 'info' | 'error') => {
  if (variant === 'error') toast.error(message)
  else toast(message)
}

/** A row's group value, as the server's group counts name it. */
type GroupCounts = Awaited<
  ReturnType<NonNullable<UseResourceViewOptions['loadGroupCounts']>>
>

/**
 * The Issues list on fixture data: saved views and preferences in memory, and
 * counts, fields and options answered as the server would.
 */
export function useFixtureView({
  available = true,
  groupCounts,
}: {
  available?: boolean
  groupCounts?: (groupBy: string) => GroupCounts
} = {}): ResourceViewController {
  const [api] = useState(createFixtureApi)
  const [preferences] = useState(createPreferences)
  const [loadGroupCounts] = useState(
    () =>
      async ({ groupBy }: { groupBy: string }) =>
        groupCounts?.(groupBy) ?? []
  )
  return useResourceView({
    resource: issueViews,
    resourceKey: issueViews.resource,
    basePath: GALLERY_PATH,
    initialPreference: preferences.initial,
    savePreference: preferences.save,
    preferencesAvailable: available,
    initialSavedViews: available ? SAVED_VIEWS : NO_VIEWS,
    savedViewsApi: api,
    loadFields,
    loadSystemCounts,
    loadGroupCounts,
    loadFieldOptions,
    onNotify,
  })
}
