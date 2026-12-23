'use client'

import { createElement as createActionIcon } from 'react'
import {
  ArchiveBox as ConsoleActionArchiveBox,
  ArrowDownFromLine as ConsoleActionArrowDownFromLine,
  Copy as ConsoleActionCopy,
  Info as ConsoleActionInfo,
  Pencil as ConsoleActionPencil,
  RefreshCw as ConsoleActionRefreshCw,
  Share2 as ConsoleActionShare2,
  Trash as ConsoleActionTrash,
} from '@/components/ui/icons'

import * as React from 'react'
import Link from 'next/link'

import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import {
  Overlay,
  OverlayMenuItem,
  OverlayMenuSeparator,
  OverlaySkeleton,
  OverlayTrigger,
  type OverlayIntent,
} from '@/design-system/adaptive/overlay/overlay'
import { USAGE_FIXTURES, usageState } from '@/features/usage/usage-fixtures'
import { UsageRing } from '@/features/usage/usage-ring'
import { UsageSheet } from '@/features/usage/usage-sheet'

type Kind = OverlayIntent | 'link'

const OPENERS: { kind: Kind; label: string }[] = [
  { kind: 'menu', label: 'Menu' },
  { kind: 'confirm', label: 'Confirm' },
  { kind: 'quick-edit', label: 'Quick edit' },
  { kind: 'form', label: 'Form' },
  { kind: 'inspector', label: 'Inspector' },
  { kind: 'picker', label: 'Picker' },
  { kind: 'link', label: 'Link inside sheet' },
]

const STATUSES = ['Active', 'Invited', 'Suspended', 'Banned', 'Deleted']

/** Fixture data that arrives after a moment, to show the loading shape (O8). */
function loadStatuses(): Promise<string[]> {
  return new Promise((resolve) => setTimeout(() => resolve(STATUSES), 600))
}

function StatusList({
  statuses,
  onPick,
}: {
  statuses: Promise<string[]>
  onPick: (status: string) => void
}) {
  const list = React.use(statuses)
  return (
    <ul role="listbox" aria-label="Status" className="flex flex-col">
      {list.map((status) => (
        <li key={status} role="option" aria-selected={false}>
          <button
            type="button"
            onClick={() => onPick(status)}
            className="hover:bg-hover min-h-(--console-row-h) w-full rounded-(--console-radius-row) px-3 text-left"
          >
            {status}
          </button>
        </li>
      ))}
    </ul>
  )
}

const USAGE_SAMPLES = [
  { name: 'Loading', usage: usageState({ phase: 'loading' }) },
  { name: 'Failed', usage: usageState({ phase: 'failed' }) },
  {
    name: 'Old',
    usage: usageState({
      summary: USAGE_FIXTURES.fleet,
      old: true,
      refreshFailed: true,
    }),
  },
  { name: 'Fleet', usage: usageState({ summary: USAGE_FIXTURES.fleet }) },
  {
    name: 'One account',
    usage: usageState({ summary: USAGE_FIXTURES.claudeOnTrack }),
  },
]

/** The usage ring and sheet in each state, from fixtures. */
function UsageSample({ name, usage }: (typeof USAGE_SAMPLES)[number]) {
  const [open, setOpen] = React.useState(false)
  const anchor = React.useRef<HTMLButtonElement>(null)
  return (
    <div className="flex items-center gap-2">
      <UsageRing
        ref={anchor}
        summary={usage.summary}
        phase={usage.phase}
        old={usage.old}
        now={usage.now}
        onOpen={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid={`open-usage-${name.toLowerCase().replace(' ', '-')}`}
      />
      <span className="text-small">{name}</span>
      <UsageSheet
        usage={usage}
        open={open}
        onOpenChange={setOpen}
        anchor={anchor}
      />
    </div>
  )
}

/**
 * Every overlay intent with fixture content, for the overlay specs and the
 * screenshots in the Phase 2 report.
 */
export function OverlaysSection() {
  const [open, setOpen] = React.useState<Kind | null>(null)
  const [last, setLast] = React.useState('nothing yet')
  const [name, setName] = React.useState('High-value accounts')
  const [draft, setDraft] = React.useState(name)
  const [statuses, setStatuses] = React.useState<Promise<string[]> | null>(null)
  const menuAnchor = React.useRef<HTMLButtonElement>(null)
  const pickerAnchor = React.useRef<HTMLButtonElement>(null)

  const setOpenFor = (kind: Kind) => (next: boolean) =>
    setOpen(next ? kind : null)
  const done = (what: string) => {
    setLast(what)
    setOpen(null)
  }

  return (
    <section
      aria-labelledby="gallery-overlays"
      data-testid="gallery-overlays"
      className="flex flex-col gap-4"
    >
      <h2 id="gallery-overlays" className="text-heading">
        Overlays
      </h2>
      <p className="text-fg-muted text-small">
        Last action: <span data-testid="overlay-last">{last}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {OPENERS.map((opener) => (
          <OverlayTrigger
            key={opener.kind}
            ref={
              opener.kind === 'menu'
                ? menuAnchor
                : opener.kind === 'picker'
                  ? pickerAnchor
                  : undefined
            }
            open={open === opener.kind}
            haspopup={opener.kind === 'menu' ? 'menu' : 'dialog'}
            data-testid={`open-${opener.kind}`}
            onClick={() => {
              if (opener.kind === 'quick-edit') setDraft(name)
              if (opener.kind === 'picker') setStatuses(loadStatuses())
              setOpen(opener.kind)
            }}
            className="border-line hover:bg-hover text-body rounded-(--console-radius-pill) border px-3 py-1.5"
          >
            {opener.label}
          </OverlayTrigger>
        ))}
      </div>

      <h3 className="text-body font-medium">Usage</h3>
      <div className="flex flex-wrap gap-4">
        {USAGE_SAMPLES.map((sample) => (
          <UsageSample key={sample.name} {...sample} />
        ))}
      </div>

      <Overlay
        id="gallery.menu"
        intent="menu"
        open={open === 'menu'}
        onOpenChange={setOpenFor('menu')}
        title="View actions"
        anchor={menuAnchor}
      >
        <OverlayMenuItem
          icon={createActionIcon(ConsoleActionPencil, { 'aria-hidden': true })}
          onClick={() => setLast('Rename')}
        >
          Rename
        </OverlayMenuItem>
        <OverlayMenuItem
          icon={createActionIcon(ConsoleActionCopy, { 'aria-hidden': true })}
          onClick={() => setLast('Duplicate')}
        >
          Duplicate
        </OverlayMenuItem>
        <OverlayMenuItem
          icon={createActionIcon(ConsoleActionShare2, { 'aria-hidden': true })}
          onClick={() => setLast('Share')}
        >
          Share
        </OverlayMenuItem>
        <OverlayMenuItem
          icon={createActionIcon(ConsoleActionArrowDownFromLine, {
            'aria-hidden': true,
          })}
          onClick={() => setLast('Export')}
        >
          Export
        </OverlayMenuItem>
        <OverlayMenuSeparator />
        <OverlayMenuItem
          icon={createActionIcon(ConsoleActionArchiveBox, {
            'aria-hidden': true,
          })}
          onClick={() => setLast('Archive')}
        >
          Archive
        </OverlayMenuItem>
        <OverlayMenuItem
          icon={createActionIcon(ConsoleActionTrash, { 'aria-hidden': true })}
          destructive
          onClick={() => setLast('Delete')}
        >
          Delete
        </OverlayMenuItem>
      </Overlay>

      <Overlay
        id="gallery.confirm"
        intent="confirm"
        open={open === 'confirm'}
        onOpenChange={setOpenFor('confirm')}
        title="Delete this view?"
        description="“High-value accounts” will be removed for you and anyone it is shared with."
        submit={{
          label: 'Delete',
          destructive: true,
          onSelect: () => done('Deleted'),
        }}
      />

      <Overlay
        id="gallery.quick-edit"
        intent="quick-edit"
        open={open === 'quick-edit'}
        onOpenChange={setOpenFor('quick-edit')}
        title="Rename view"
        submit={{
          label: 'Save',
          form: 'gallery-rename',
          disabled: draft.trim() === '' || draft === name,
        }}
      >
        <form
          id="gallery-rename"
          onSubmit={(event) => {
            event.preventDefault()
            setName(draft.trim())
            done(`Renamed to ${draft.trim()}`)
          }}
        >
          <Label htmlFor="gallery-rename-name" className="sr-only">
            Name
          </Label>
          <Input
            id="gallery-rename-name"
            value={draft}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
          />
        </form>
      </Overlay>

      <Overlay
        id="gallery.form"
        intent="form"
        open={open === 'form'}
        onOpenChange={setOpenFor('form')}
        title="New organization"
        size="md"
        submit={{ label: 'Save', form: 'gallery-form' }}
      >
        <form
          id="gallery-form"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            done('Organization saved')
          }}
        >
          {[
            ['gallery-form-name', 'Name', 'Island Commerce'],
            ['gallery-form-slug', 'Handle', 'island-commerce'],
            ['gallery-form-email', 'Billing email', 'billing@example.test'],
          ].map(([id, label, placeholder]) => (
            <div key={id} className="flex flex-col gap-1.5">
              <Label htmlFor={id}>{label}</Label>
              <Input id={id} placeholder={placeholder} />
            </div>
          ))}
        </form>
      </Overlay>

      <Overlay
        id="gallery.inspector"
        intent="inspector"
        open={open === 'inspector'}
        onOpenChange={setOpenFor('inspector')}
        title="Filters"
        detents={[0.5, 1]}
        headerActions={[
          {
            id: 'refresh',
            label: 'Refresh',
            icon: createActionIcon(ConsoleActionRefreshCw, {
              'aria-hidden': true,
            }),
            onSelect: () => setLast('Refreshed'),
          },
          {
            id: 'info',
            label: 'About filters',
            icon: createActionIcon(ConsoleActionInfo, { 'aria-hidden': true }),
            onSelect: () => setLast('Info'),
          },
        ]}
      >
        <div className="flex flex-col gap-2">
          {[
            'Status is Active',
            'Created in the last 30 days',
            'Plan is Pro',
          ].map((row) => (
            <div
              key={row}
              className="bg-panel flex min-h-(--console-row-h) items-center rounded-(--console-radius-row) px-3"
            >
              {row}
            </div>
          ))}
          {Array.from({ length: 12 }, (_, index) => (
            <p key={index} className="text-fg-muted text-small">
              Filler row {index + 1}, so the sheet has something to scroll.
            </p>
          ))}
        </div>
      </Overlay>

      <Overlay
        id="gallery.picker"
        intent="picker"
        open={open === 'picker'}
        onOpenChange={setOpenFor('picker')}
        title="Status"
        anchor={pickerAnchor}
        loading={<OverlaySkeleton rows={5} label="Loading statuses" />}
      >
        {statuses ? (
          <StatusList
            statuses={statuses}
            onPick={(status) => done(`Picked ${status}`)}
          />
        ) : null}
      </Overlay>

      <Overlay
        id="gallery.link"
        intent="inspector"
        open={open === 'link'}
        onOpenChange={setOpenFor('link')}
        title="Go somewhere"
        detents={[0.5]}
      >
        <p className="text-fg-muted">
          The link closes this sheet, then navigates; back returns here with the
          sheet closed.
        </p>
        <Link
          href="/dev/adaptive?section=environment"
          data-testid="sheet-link"
          className="text-accent-fg underline"
        >
          Open the environment section
        </Link>
      </Overlay>
    </section>
  )
}
