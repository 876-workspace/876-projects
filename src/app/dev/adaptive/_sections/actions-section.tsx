'use client'

import { createElement as createActionIcon } from 'react'
import {
  ArchiveBox as ConsoleActionArchiveBox,
  ArrowDownFromLine as ConsoleActionArrowDownFromLine,
  ArrowUpFromLine as ConsoleActionArrowUpFromLine,
  Funnel as ConsoleActionFunnel,
  Plus as ConsoleActionPlus,
  Share2 as ConsoleActionShare2,
  Trash as ConsoleActionTrash,
} from '@/components/ui/icons'

import * as React from 'react'

import {
  ActionCommandsProvider,
  useActionCommands,
} from '@/design-system/adaptive/actions/action-commands'
import { PhoneActionsRegistry } from '@/design-system/adaptive/actions/phone-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { PageChromeProvider } from '@/design-system/adaptive/shell/page-chrome'
import { PhoneTopBar } from '@/design-system/adaptive/shell/phone-top-bar'
import {
  createGoalAction,
  createIssueAction,
  OPEN_SEARCH_COMMAND,
  openSearchAction,
} from '@/design-system/adaptive/actions/projects-common-actions'

/** One primary, two secondaries and four overflow actions in three groups. */
export const GALLERY_ACTIONS: PageAction[] = [
  {
    id: 'gallery.add',
    kind: 'command',
    command: 'gallery.add',
    label: 'Add',
    icon: createActionIcon(ConsoleActionPlus, { 'aria-hidden': true }),
    placement: 'primary',
  },
  {
    id: 'gallery.share',
    kind: 'command',
    command: 'gallery.share',
    label: 'Share',
    icon: createActionIcon(ConsoleActionShare2, { 'aria-hidden': true }),
    placement: 'secondary',
  },
  {
    id: 'gallery.filters',
    kind: 'overlay',
    overlay: 'gallery.actions.filters',
    label: 'Filters',
    icon: createActionIcon(ConsoleActionFunnel, { 'aria-hidden': true }),
    placement: 'secondary',
  },
  {
    id: 'gallery.export',
    kind: 'command',
    command: 'gallery.export',
    label: 'Export',
    icon: createActionIcon(ConsoleActionArrowDownFromLine, {
      'aria-hidden': true,
    }),
    placement: 'overflow',
    group: 'transfer',
  },
  {
    id: 'gallery.import',
    kind: 'command',
    command: 'gallery.import',
    label: 'Import',
    icon: createActionIcon(ConsoleActionArrowUpFromLine, {
      'aria-hidden': true,
    }),
    placement: 'overflow',
    group: 'transfer',
    disabled: true,
    disabledReason: 'Coming soon',
  },
  {
    id: 'gallery.archive',
    kind: 'command',
    command: 'gallery.archive',
    label: 'Archive',
    icon: createActionIcon(ConsoleActionArchiveBox, { 'aria-hidden': true }),
    placement: 'overflow',
    group: 'manage',
  },
  {
    id: 'gallery.delete',
    kind: 'overlay',
    overlay: 'gallery.actions.delete',
    label: 'Delete',
    icon: createActionIcon(ConsoleActionTrash, { 'aria-hidden': true }),
    placement: 'overflow',
    tone: 'destructive',
    group: 'danger',
  },
]

const HEADERS = {
  fixtures: { title: 'Fixtures', actions: GALLERY_ACTIONS },
  issues: {
    title: 'Issues',
    actions: [createIssueAction('issues'), openSearchAction('issues')],
  },
  goals: { title: 'Goals', actions: [createGoalAction('goals')] },
} as const

type HeaderKey = keyof typeof HEADERS

function Fixture({ header }: { header: HeaderKey }) {
  const [last, setLast] = React.useState('nothing yet')
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  useActionCommands({
    'gallery.add': () => setLast('Add'),
    'gallery.share': () => setLast('Share'),
    'gallery.export': () => setLast('Export'),
    'gallery.archive': () => setLast('Archive'),
    [OPEN_SEARCH_COMMAND]: () => setLast('Search'),
  })
  const { title, actions } = HEADERS[header]
  return (
    <>
      <PageHeader.Root>
        <PageHeader.Title>
          <h2 className="text-title">{title}</h2>
        </PageHeader.Title>
        <PageHeader.Actions actions={actions} />
        <PageHeader.Controls>
          <p className="text-fg-muted text-small">
            Last action: <span data-testid="action-last">{last}</span>
          </p>
        </PageHeader.Controls>
      </PageHeader.Root>
      <Overlay
        id="gallery.actions.filters"
        intent="inspector"
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        title="Filters"
        detents={[0.5, 1]}
      >
        <p className="text-fg-muted">Filters for the fixture list.</p>
      </Overlay>
      <Overlay
        id="gallery.actions.delete"
        intent="confirm"
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete these fixtures?"
        description="They are removed for everyone."
        submit={{
          label: 'Delete',
          destructive: true,
          onSelect: () => {
            setLast('Deleted')
            setDeleteOpen(false)
          },
        }}
      />
    </>
  )
}

/**
 * A page header with every kind of action. On phones the actions move to the
 * top bar's actions capsule; on wider screens they are buttons and a
 * `⋯` menu.
 */
export function ActionsSection() {
  const [header, setHeader] = React.useState<HeaderKey>('fixtures')
  return (
    <ActionCommandsProvider>
      <PhoneActionsRegistry>
        <PageChromeProvider>
          <section
            aria-labelledby="gallery-actions"
            data-testid="gallery-actions"
            className="flex flex-col gap-4"
          >
            <h2 id="gallery-actions" className="sr-only">
              Actions
            </h2>
            <div
              role="group"
              aria-label="Header"
              className="flex flex-wrap gap-2"
            >
              {(Object.keys(HEADERS) as HeaderKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={header === key}
                  data-testid={`header-${key}`}
                  onClick={() => setHeader(key)}
                  className="border-line hover:bg-hover text-body aria-pressed:bg-filled rounded-(--console-radius-pill) border px-3 py-1.5"
                >
                  {HEADERS[key].title}
                </button>
              ))}
            </div>
            <Fixture key={header} header={header} />
          </section>
          <PhoneTopBar defaults={{ config: 'root-page', back: null }} />
        </PageChromeProvider>
      </PhoneActionsRegistry>
    </ActionCommandsProvider>
  )
}
