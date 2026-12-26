'use client'

import * as React from 'react'
import Link from 'next/link'

import { SearchIcon } from '@/components/ui/icons'

import { NavIcon } from '@/components/shell/nav-icons'
import {
  ActionCommandsProvider,
  useActionCommands,
} from '@/design-system/adaptive/actions/action-commands'
import { PhoneActionsRegistry } from '@/design-system/adaptive/actions/phone-actions'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import {
  MoreNavigation,
  MoreOverlay,
  type MoreGroup,
  type MorePresentation,
} from '@/design-system/adaptive/shell/more-navigation'
import {
  PageChrome,
  PageChromeProvider,
  type PageChromeDeclaration,
} from '@/design-system/adaptive/shell/page-chrome'
import { PhoneDock } from '@/design-system/adaptive/shell/phone-dock'
import { PhoneTopBar } from '@/design-system/adaptive/shell/phone-top-bar'
import { StatusRing } from '@/design-system/adaptive/shell/status-ring'
import type { TopBarConfigName } from '@/design-system/adaptive/shell/top-bar-config'
import { cn } from '@/lib/utils'

import { SHELL_FIXTURE_NAMES, type ShellFixtureName } from '../sections'
import { GALLERY_ACTIONS } from './actions-section'
import { SidebarDemo } from './sidebar-demo'

const BASE = '/dev/adaptive?section=shell'

type ShellFixture = {
  label: string
  config: TopBarConfigName
  title: string
  subtitle?: string
  back?: { href: string; label: string }
  /** Page actions in the header (published to the top bar on phones). */
  actions?: boolean
  /** A record's progress ring in the status slot. */
  status?: boolean
}

/**
 * One fixture per top bar configuration, with titles long enough to test
 * truncation.
 */
export const SHELL_FIXTURES = {
  'root-list': {
    label: 'Root list',
    config: 'root-list',
    title: 'Issues',
    actions: true,
  },
  'root-page': {
    label: 'Root page',
    config: 'root-page',
    title: 'Home',
  },
  'pushed-list': {
    label: 'Pushed list',
    config: 'pushed-list',
    title: 'Webhook endpoints for the Northern Region Operations Group',
    back: { href: `${BASE}&fixture=settings`, label: 'Settings' },
    actions: true,
  },
  record: {
    label: 'Record',
    config: 'record',
    title:
      'Move the Kingston warehouse checklist onto the shared delivery board',
    subtitle: 'PROJ-1204 · Northern Region Operations',
    back: { href: `${BASE}&fixture=root-list`, label: 'Issues' },
    actions: true,
    status: true,
  },
  form: {
    label: 'Form',
    config: 'form',
    title: 'Edit the issue description for a very long checklist title',
    back: { href: `${BASE}&fixture=record`, label: 'PROJ-1204' },
  },
  settings: {
    label: 'Settings',
    config: 'pushed-page',
    title: 'Notification settings and delivery preferences',
    back: { href: `${BASE}&fixture=root-page`, label: 'Settings' },
  },
} as const satisfies Record<ShellFixtureName, ShellFixture>

/** The gallery index for the shell: links to each fixture and toggle. */
export function ShellSection() {
  return (
    <section
      aria-labelledby="gallery-shell"
      data-testid="gallery-shell"
      className="flex flex-col gap-4"
    >
      <h2 id="gallery-shell" className="text-heading text-fg">
        Shell fixtures
      </h2>
      <p className="text-fg-muted text-body">
        Each fixture is a full phone page: top bar, large title, rows and dock.
        Open them at 390 × 844.
      </p>
      <ul className="flex flex-col gap-2">
        {SHELL_FIXTURE_NAMES.map((name) => (
          <li key={name} className="flex flex-wrap items-center gap-2">
            <span className="text-body text-fg min-w-32">
              {SHELL_FIXTURES[name].label}
            </span>
            {(['light', 'dark'] as const).map((theme) => (
              <Link
                key={theme}
                href={`${BASE}&fixture=${name}&theme=${theme}`}
                data-testid={`shell-${name}-${theme}`}
                className="ds-chip"
              >
                {theme}
              </Link>
            ))}
            <Link
              href={`${BASE}&fixture=${name}&perf=lite`}
              className="ds-chip"
            >
              lite
            </Link>
          </li>
        ))}
        <li className="flex flex-wrap items-center gap-2">
          <span className="text-body text-fg min-w-32">More</span>
          <Link
            href={`${BASE}&fixture=root-list&more=sheet`}
            data-testid="shell-more-sheet"
            className="ds-chip"
          >
            Bottom sheet
          </Link>
          <Link
            href={`${BASE}&fixture=root-list&more=drawer`}
            data-testid="shell-more-drawer"
            className="ds-chip"
          >
            Side drawer
          </Link>
        </li>
      </ul>
      <h3 className="text-body text-fg font-medium">Desktop sidebar</h3>
      <SidebarDemo />
    </section>
  )
}

const MORE_GROUPS: MoreGroup[] = [
  {
    key: 'plan',
    label: 'Plan',
    entries: [
      {
        key: 'docs',
        href: '#',
        title: 'Docs',
        icon: <NavIcon icon="forms" className="size-full" />,
        current: false,
      },
      {
        key: 'initiatives',
        href: '#',
        title: 'Initiatives',
        icon: <NavIcon icon="initiatives" className="size-full" />,
        current: false,
      },
      {
        key: 'goals',
        href: '#',
        title: 'Goals',
        icon: <NavIcon icon="goals" className="size-full" />,
        current: false,
      },
      {
        key: 'cycles',
        href: '#',
        title: 'Cycles',
        icon: <NavIcon icon="cycles" className="size-full" />,
        current: false,
      },
    ],
  },
  {
    key: 'settings',
    entries: [
      {
        key: 'settings',
        href: '#',
        title: 'Settings',
        icon: <NavIcon icon="settings" className="size-full" />,
        current: false,
      },
      {
        key: 'install',
        href: '#',
        title: 'Install app',
        icon: <NavIcon icon="install" className="size-full" />,
        current: false,
      },
    ],
  },
]

const DOCK_TABS = [
  { key: 'home', label: 'Home', icon: 'dashboard' },
  { key: 'my-work', label: 'My Work', icon: 'my-work' },
  { key: 'projects', label: 'Projects', icon: 'projects' },
  { key: 'issues', label: 'Issues', icon: 'issues' },
] as const

/**
 * A fixture page, rendered without the gallery's chrome so it looks like a
 * real phone screen: the top bar, the large title, enough rows to scroll and
 * the dock.
 */
export function ShellFixturePage({
  fixture,
  more,
  theme,
  perf,
}: {
  fixture: ShellFixtureName
  more: MorePresentation | null
  theme: 'light' | 'dark' | null
  perf: 'full' | 'lite' | null
}) {
  const spec: ShellFixture = SHELL_FIXTURES[fixture]
  const [moreOpen, setMoreOpen] = React.useState(more !== null)

  React.useEffect(() => {
    const root = document.documentElement
    if (theme) root.classList.toggle('dark', theme === 'dark')
    if (perf) root.dataset.perf = perf
  }, [theme, perf])

  const chrome: PageChromeDeclaration = {
    config: spec.config,
    title: spec.title,
    subtitle: spec.subtitle,
    back: spec.back ?? false,
    status: spec.status ? (
      <StatusRing value={72} display="72" label="72% complete" tone="info" />
    ) : undefined,
  }

  return (
    <ActionCommandsProvider>
      <PhoneActionsRegistry>
        <PageChromeProvider>
          <div
            data-console-ds=""
            data-slot="shell-fixture"
            data-fixture={fixture}
            className="bg-frame text-fg min-h-dvh"
          >
            <PhoneTopBar
              defaults={{ config: spec.config, back: spec.back ?? null }}
            />
            <main className="mx-auto flex max-w-(--console-page-max) flex-col gap-(--console-page-gap) px-(--console-page-pad-left) pb-(--console-dock-clearance)">
              <PageChrome {...chrome} />
              <FixtureHeader spec={spec} />
              <FixtureRows />
            </main>
            <PhoneDock
              tabs={DOCK_TABS.map((tab) => ({
                key: tab.key,
                href: '#',
                label: tab.label,
                title: tab.label,
                icon: <NavIcon icon={tab.icon} className="size-6 shrink-0" />,
                current: tab.key === 'issues',
              }))}
              moreOpen={moreOpen}
              moreCurrent={false}
              onMore={() => setMoreOpen(true)}
              search={
                <button
                  type="button"
                  aria-label="Search"
                  className="ds-dock-search"
                >
                  <SearchIcon aria-hidden="true" className="size-6" />
                </button>
              }
            />
            <MoreOverlay
              presentation={more ?? 'sheet'}
              open={moreOpen}
              onOpenChange={setMoreOpen}
            >
              <MoreNavigation
                groups={MORE_GROUPS}
                account={{
                  name: 'Raheem Gallery-Fixture',
                  email: 'fixture@example.com',
                  avatar: null,
                  initials: 'RG',
                }}
                onNavigate={() => setMoreOpen(false)}
              />
            </MoreOverlay>
          </div>
        </PageChromeProvider>
      </PhoneActionsRegistry>
    </ActionCommandsProvider>
  )
}

function FixtureHeader({ spec }: { spec: ShellFixture }) {
  useActionCommands({
    'gallery.add': () => undefined,
    'gallery.share': () => undefined,
    'gallery.export': () => undefined,
    'gallery.archive': () => undefined,
  })
  return (
    <PageHeader.Root>
      <PageHeader.Title>
        <h1
          className={cn(
            'text-title text-fg',
            spec.config === 'record' && 'text-display'
          )}
        >
          {spec.title}
        </h1>
      </PageHeader.Title>
      {spec.actions ? <PageHeader.Actions actions={GALLERY_ACTIONS} /> : null}
    </PageHeader.Root>
  )
}

function FixtureRows() {
  return (
    <ul
      data-testid="shell-rows"
      className="border-line bg-raised flex flex-col rounded-(--console-radius-card) border"
    >
      {Array.from({ length: 40 }, (_, index) => (
        <li
          key={index}
          className="border-divider text-body flex min-h-(--console-row-h) items-center border-b px-(--console-header-controls-gap) last:border-b-0"
        >
          Fixture row {index + 1}
        </li>
      ))}
    </ul>
  )
}
