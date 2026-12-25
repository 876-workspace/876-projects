'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { SavedViewConflictError, type ListView } from '@876/projects/list-views'
import {
  encodeFilterParam,
  issueViews,
  viewDefinitionSchema,
  type ResourceViewField,
  type ViewGroup,
} from '@876/projects/views'

import {
  useResourceView,
  type RelationOptionsParams,
} from '@/components/ui/views/use-resource-view'
import { PageHeader } from '@/design-system/layout/page'
import {
  ResourceManageViews,
  ResourceViewHeading,
  ResourceViewProvider,
  ResourceViewSubbar,
} from '@/design-system/views'
import {
  withPins,
  type PinnedViewPreference,
  type SavedViewsApi,
  type ViewPreferenceAction,
} from '@/lib/views/saved-view-hooks'

const BASE = '/dev/adaptive'
const SECTION = `${BASE}?section=views`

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
const EVERY_TYPE: ViewGroup = {
  logic: 'and',
  conditions: [
    { field: 'title', operator: 'contains', value: 'warehouse' },
    { field: 'priority', operator: 'is-any-of', value: ['high'] },
    { field: 'assignee', operator: 'has-any', value: ['user_rhea'] },
    { field: 'label', operator: 'has-any', value: ['label_bug'] },
    { field: 'project', operator: 'has-any', value: ['project_3'] },
    { field: 'estimate', operator: 'greater-than', value: 3 },
    { field: 'dueDate', operator: 'relative', value: 'last-n-days:30' },
    { field: 'blocked', operator: 'equals', value: true },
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

const changed = (view: string) =>
  `${SECTION}&view=${view}&filter=${encodeURIComponent(
    encodeFilterParam({
      logic: 'and',
      conditions: [
        { field: 'priority', operator: 'is-any-of', value: ['urgent'] },
      ],
    })
  )}`

/** One link per heading state; New view and Edit filters reach the editor. */
const STATES = [
  { label: 'Standard view', href: SECTION },
  {
    label: 'Standard view with conditions',
    href: changed('system%3Aactive'),
  },
  { label: 'Saved view', href: `${SECTION}&view=saved%3Amine` },
  { label: 'Saved view, changed', href: changed('saved%3Amine') },
  { label: 'Another person’s view, changed', href: changed('saved%3Ashared') },
  {
    label: 'Someone else saves first (press Save)',
    href: changed('saved%3Acontested'),
  },
  {
    label: 'Every field type',
    href: `${SECTION}&filter=${encodeURIComponent(encodeFilterParam(EVERY_TYPE))}`,
  },
  { label: 'Saved views unavailable', href: `${SECTION}&saved=off` },
  { label: 'Manage views', href: `${SECTION}&manage=1` },
]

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

/**
 * The view heading, filter panel and Manage views on fixture data: every
 * heading state, every field type, and a real create, edit and discard.
 */
export function ViewsSection() {
  const params = useSearchParams()
  const available = params.get('saved') !== 'off'
  const [api] = useState(createFixtureApi)
  const [preferences] = useState(createPreferences)
  const view = useResourceView({
    resource: issueViews,
    resourceKey: issueViews.resource,
    basePath: BASE,
    initialPreference: preferences.initial,
    savePreference: preferences.save,
    preferencesAvailable: available,
    initialSavedViews: available ? SAVED_VIEWS : NO_VIEWS,
    savedViewsApi: api,
    loadFields,
    loadSystemCounts,
    loadFieldOptions,
    onNotify,
  })
  return (
    <section
      data-testid="gallery-views"
      aria-labelledby="gallery-views-title"
      className="flex flex-col gap-4"
    >
      <h2 id="gallery-views-title" className="text-heading text-fg">
        Views
      </h2>
      <ul className="ds-chip-row">
        {STATES.map((state) => (
          <li key={state.label}>
            <Link href={state.href} className="ds-chip">
              {state.label}
            </Link>
          </li>
        ))}
      </ul>
      <ResourceViewProvider view={view}>
        {params.has('manage') ? (
          <ResourceManageViews savedViewsAvailable={available} />
        ) : (
          <>
            <PageHeader>
              <ResourceViewHeading
                label="Issues"
                manageHref={`${SECTION}&manage=1`}
                savedViewsAvailable={available}
              />
            </PageHeader>
            <ResourceViewSubbar />
          </>
        )}
      </ResourceViewProvider>
    </section>
  )
}

const NO_VIEWS: ListView[] = []
