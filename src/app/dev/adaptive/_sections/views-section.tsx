'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { encodeFilterParam, type ViewGroup } from '@876/projects/views'

import { PageHeader } from '@/design-system/layout/page'
import {
  ResourceManageViews,
  ResourceViewHeading,
  ResourceViewProvider,
  ResourceViewSubbar,
} from '@/design-system/views'

import { GALLERY_PATH, useFixtureView } from './fixture-view'

const SECTION = `${GALLERY_PATH}?section=views`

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

/**
 * The view heading, filter panel and Manage views on fixture data: every
 * heading state, every field type, and a real create, edit and discard.
 */
export function ViewsSection() {
  const params = useSearchParams()
  const available = params.get('saved') !== 'off'
  const view = useFixtureView({ available })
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
