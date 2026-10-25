import { afterEach, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { createRoot, type Root } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Plus, ShareIcon, Building2 } from '@/components/ui/icons'

import '../src/app/globals.css'
import { ProjectsFrame } from '../src/design-system/layout/projects-frame.js'
import { ProjectsSidebar } from '../src/design-system/layout/projects-sidebar.js'
import { ProjectsPageHeader } from '../src/design-system/layout/projects-page-header.js'
import { ProjectsTabStrip } from '../src/design-system/layout/projects-tab-strip.js'
import { ProjectsButton } from '../src/design-system/primitives/projects-button.js'
import { ProjectsSegmentedControl } from '../src/design-system/primitives/projects-segmented-control.js'
import { ProjectsFilterSelect } from '../src/design-system/primitives/projects-filter-select.js'
import {
  ProjectsCard,
  ProjectsCardHeader,
} from '../src/design-system/primitives/projects-card.js'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '../src/design-system/primitives/projects-section-header.js'
import { ProjectsTableCard } from '../src/design-system/data/projects-table-card.js'
import { ProjectsTable } from '../src/design-system/data/projects-table.js'
import { ProjectsTableRow } from '../src/design-system/data/projects-table-row.js'
import { StatusChip } from '../src/design-system/data/status-dot.js'
import { StatBlock } from '../src/design-system/data/stat-block.js'
import { FactRail, FactRow } from '../src/design-system/layout/detail-fact-rail.js'
import {
  ProjectsDialog,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogFooter,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '../src/design-system/overlays/projects-dialog.js'
import { ProjectsSwitch } from '../src/design-system/primitives/projects-switch.js'

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects',
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))

const OUT = '__screenshots__/specimen'

const navigation = [
  {
    key: 'work',
    label: 'Work',
    entries: [
      { key: 'home', title: 'Home', href: '/', icon: 'home' },
      { key: 'my-work', title: 'My Work', href: '/my-work', icon: 'inbox' },
      { key: 'time', title: 'Time', href: '/time', icon: 'clock' },
    ],
  },
  {
    key: 'plan',
    label: 'Plan',
    entries: [
      { key: 'projects', title: 'Projects', href: '/projects', icon: 'folder' },
      { key: 'issues', title: 'Issues', href: '/issues', icon: 'list' },
      { key: 'cycles', title: 'Cycles', href: '/cycles', icon: 'refresh' },
      {
        key: 'calendar',
        title: 'Calendar',
        href: '/calendar',
        icon: 'calendar',
      },
    ],
  },
  { key: 'track', label: 'Track', entries: [] },
]

const rows = [
  [
    'Triage',
    'TRI · Incoming requests and bugs',
    'Raheem McDonald',
    'Active',
    'info',
    'On track',
    'positive',
    'Nov 14, 2026',
  ],
  [
    'Client portal',
    'POR · Customer-facing workspace',
    'Ada Lovelace',
    'Active',
    'info',
    'At risk',
    'warning',
    'Dec 2, 2026',
  ],
  [
    'Billing migration',
    'BIL · Move invoices to Books',
    'No lead',
    'Paused',
    'warning',
    'Off track',
    'negative',
    '—',
  ],
  [
    'Mobile app',
    'MOB · Native shell and offline',
    'Grace Hopper',
    'Completed',
    'positive',
    'On track',
    'positive',
    'Sep 30, 2026',
  ],
] as const

function Specimen({ dialog }: { dialog: boolean }) {
  return (
    <ProjectsFrame
      sidebar={
        <ProjectsSidebar
          navigation={navigation as never}
          user={{
            name: 'Raheem McDonald',
            email: 'r@example.com',
            avatar: null,
          }}
          currentOrg={{
            id: 'o',
            name: 'Efesto Technologies',
            slug: 'e',
            role: 'owner',
          }}
          orgs={[]}
          uiFeatures={
            {
              searchBar: true,
              themeSwitcher: true,
              globalAdd: false,
              orgSwitcher: false,
            } as never
          }
          notificationCount={3}
          searchNavigation={[]}
          createActions={[]}
        />
      }
      mobileBar={null}
    >
      <div className="projects-page">
        <ProjectsPageHeader
          breadcrumbs={[
            { label: 'Projects', href: '/projects' },
            { label: 'All projects' },
          ]}
          title="Projects"
          description="Active projects in this organization."
          actions={
            <>
              <ProjectsSegmentedControl
                ariaLabel="Scope"
                value="active"
                options={[
                  { value: 'active', label: 'Active', href: '#' },
                  { value: 'all', label: 'All', href: '#' },
                ]}
              />
              <ProjectsFilterSelect
                ariaLabel="Status"
                value="active"
                options={[
                  { value: 'active', label: 'Status: Active', href: '#' },
                ]}
              />
              <ProjectsButton variant="secondary">
                <ShareIcon aria-hidden="true" />
                Share
              </ProjectsButton>
              <ProjectsButton>
                <Plus aria-hidden="true" />
                New project
              </ProjectsButton>
            </>
          }
        />
        <div className="projects-toolbar">
          <span className="projects-toolbar-label">Filters</span>
          <span className="projects-chip">
            Project <strong>All</strong>
          </span>
          <span className="projects-chip">
            Lead <strong>Anyone</strong>
          </span>
          <span className="projects-chip" data-active="true">
            Health <strong>At risk</strong>
          </span>
          <ProjectsButton variant="outline" size="sm" className="ml-auto">
            Reset
          </ProjectsButton>
        </div>
        <ProjectsTableCard
          title="Biggest delivery gaps"
          description="4 projects in this view"
          action={
            <ProjectsButton variant="outline" size="icon" aria-label="More">
              ⋯
            </ProjectsButton>
          }
        >
          <div className="hidden sm:block">
            <ProjectsTable
              caption="Projects"
              columns={[
                { key: 'p', header: 'Project' },
                { key: 'l', header: 'Lead' },
                { key: 's', header: 'Status' },
                { key: 'h', header: 'Health' },
                { key: 't', header: 'Target', className: 'projects-numeric' },
              ]}
            >
              {rows.map(
                ([name, meta, lead, status, st, health, ht, target], i) => (
                  <ProjectsTableRow key={name} href={`#${i}`}>
                    <td className="max-w-0 min-w-56">
                      <a href="#" className="projects-cell-title">
                        {name}
                      </a>
                      <span className="projects-cell-meta">{meta}</span>
                    </td>
                    <td className="text-fg-body">{lead}</td>
                    <td>
                      <StatusChip tone={st}>{status}</StatusChip>
                    </td>
                    <td>
                      <StatusChip tone={ht}>{health}</StatusChip>
                    </td>
                    <td className="projects-numeric text-fg-body">{target}</td>
                  </ProjectsTableRow>
                )
              )}
            </ProjectsTable>
          </div>
          <div className="projects-list-rows sm:hidden">
            {rows.map(([name, meta, , , , health, ht]) => (
              <a key={name} href="#" className="projects-list-row">
                <span className="min-w-0 flex-1">
                  <span className="projects-cell-title">{name}</span>
                  <span className="projects-cell-meta">{meta}</span>
                </span>
                <StatusChip tone={ht}>{health}</StatusChip>
              </a>
            ))}
          </div>
        </ProjectsTableCard>
        <ProjectsTabStrip
          tabs={[
            'Overview',
            'Activity',
            'Plans',
            'Docs',
            'Posts',
            'Clients',
            'Gantt',
            'Finance',
            'Time',
          ].map((label, i) => ({
            label,
            href: i === 0 ? '/projects' : `/projects/x/${label.toLowerCase()}`,
            exact: true,
          }))}
        />
        <div className="flex min-w-0 flex-col gap-4 lg:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <ProjectsSection>
              <ProjectsSectionHeader
                title="Project health"
                detail="3 of 12 complete"
                href="#"
              />
              <ProjectsCard>
                <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                  <StatBlock label="Open" value="9" />
                  <StatBlock label="In progress" value="4" />
                  <StatBlock label="Overdue" value="1" />
                  <StatBlock label="Completed" value="3" />
                </div>
              </ProjectsCard>
            </ProjectsSection>
            <ProjectsCard>
              <ProjectsCardHeader
                title="Recent work"
                description="Updated in the last 7 days"
                action={
                  <a className="projects-section-action" href="#">
                    All 42 ›
                  </a>
                }
              />
            </ProjectsCard>
          </div>
          <FactRail>
            <dl>
              <FactRow label="Status">
                <StatusChip tone="info">Active</StatusChip>
              </FactRow>
              <FactRow label="Lead">Raheem McDonald</FactRow>
              <FactRow label="Customer">Brookside Apartments</FactRow>
              <FactRow label="Target">Nov 14, 2026</FactRow>
            </dl>
          </FactRail>
        </div>
      </div>
      {dialog ? (
        <ProjectsDialog open>
          <ProjectsDialogContent>
            <ProjectsDialogHeader icon={<Building2 />}>
              <ProjectsDialogTitle>Project appearance</ProjectsDialogTitle>
              <ProjectsDialogDescription>
                Type and icon shown across lists and Home.
              </ProjectsDialogDescription>
            </ProjectsDialogHeader>
            <label className="text-small flex items-center justify-between gap-3">
              Detect automatically
              <ProjectsSwitch checked aria-label="Detect automatically" />
            </label>
            <ProjectsDialogFooter>
              <ProjectsButton variant="secondary">Cancel</ProjectsButton>
              <ProjectsButton>Save appearance</ProjectsButton>
            </ProjectsDialogFooter>
          </ProjectsDialogContent>
        </ProjectsDialog>
      ) : null}
    </ProjectsFrame>
  )
}

let root: Root | undefined
afterEach(() => {
  root?.unmount()
  document.body.replaceChildren()
  document.documentElement.classList.remove('dark', 'light')
})

for (const [label, width, height] of [
  ['desktop', 1280, 860],
  ['mobile', 390, 844],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    for (const dialog of [false, true]) {
      if (dialog && (label === 'mobile' || theme === 'dark')) continue
      it(`renders the specimen (${label}, ${theme}${dialog ? ', dialog' : ''})`, async () => {
        await page.viewport(width, height)
        document.documentElement.classList.add(theme)
        const host = document.createElement('div')
        document.body.append(host)
        root = createRoot(host)
        flushSync(() => root!.render(<Specimen dialog={dialog} />))
        await expect
          .element(
            dialog
              ? page.getByRole('heading', { name: 'Project appearance' })
              : page.getByRole('heading', { name: 'Projects', level: 1 })
          )
          .toBeVisible()
        await new Promise((resolve) => setTimeout(resolve, 300))
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
        await page.screenshot({
          path: `${OUT}/${label}-${theme}${dialog ? '-dialog' : ''}.png`,
        })
      })
    }
  }
}
