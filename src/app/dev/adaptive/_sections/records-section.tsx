'use client'

import {
  ArchiveBox,
  ArrowTopRightOnSquareIcon,
  ChatBubbleLeftIcon,
  DocumentTextIcon,
  ListBulletIcon,
  Pencil,
  Trash,
  UserPlus,
} from '@/components/ui/icons'

import * as React from 'react'
import Link from 'next/link'

import { NavIcon } from '@/components/shell/nav-icons'
import { ActionCommandsProvider } from '@/design-system/adaptive/actions/action-commands'
import { PhoneActionsRegistry } from '@/design-system/adaptive/actions/phone-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { FormActions } from '@/design-system/adaptive/form/form-actions'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { useOverlayOpen } from '@/design-system/adaptive/overlay/use-overlay-open'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import type { RecordStatus } from '@/design-system/adaptive/record-detail/record-hero'
import {
  PageChrome,
  PageChromeProvider,
} from '@/design-system/adaptive/shell/page-chrome'
import { PhoneDock } from '@/design-system/adaptive/shell/phone-dock'
import { PhoneTopBar } from '@/design-system/adaptive/shell/phone-top-bar'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/design-system/primitives/avatar'

import { RECORD_FIXTURE_NAMES, type RecordFixtureName } from '../sections'

const BASE = '/dev/adaptive?section=records'

/** A local picture for the avatar fixtures, so the gallery calls nothing. */
const AVATAR_FIXTURE =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#3f6f5a"/><circle cx="32" cy="26" r="12" fill="#e7d3b5"/><rect x="14" y="42" width="36" height="22" rx="11" fill="#e7d3b5"/></svg>'
  )

type RecordFixture = {
  label: string
  kind: 'issue' | 'project' | 'form'
  name: string
  subtitle?: string
  media?: boolean
  status?: RecordStatus
  meta: string[]
  archived?: boolean
  /** The viewer may edit and delete. */
  canEdit: boolean
}

/**
 * Record fixtures (Phase 5): issues and projects in the states the record
 * header must hold up in. Each renders as a whole page with the phone shell,
 * so Playwright can test it at 320, 390, 768 and 1440 widths without a
 * session (Console D14).
 */
export const RECORD_FIXTURES: Record<RecordFixtureName, RecordFixture> = {
  issue: {
    label: 'Issue',
    kind: 'issue',
    name: 'Verify the release checklist',
    subtitle: 'PROJ-34',
    media: true,
    status: { label: 'In progress', tone: 'info' },
    meta: ['PROJ-34', 'High', 'Task'],
    canEdit: true,
  },
  'long-title': {
    label: 'Long title',
    kind: 'issue',
    name: 'Move every record page in 876 Projects onto the adaptive record detail',
    subtitle: 'PROJ-982',
    media: true,
    meta: ['PROJ-982', 'Urgent', 'Story', 'Parent PROJ-980'],
    canEdit: true,
  },
  'no-media': {
    label: 'No media',
    kind: 'issue',
    name: 'Write the rollout note',
    meta: ['PROJ-41', 'Task'],
    canEdit: true,
  },
  archived: {
    label: 'Archived',
    kind: 'issue',
    name: 'Retire the old dock',
    status: { label: 'Archived', tone: 'neutral' },
    archived: true,
    media: true,
    meta: ['PROJ-12', 'Chore'],
    canEdit: true,
  },
  viewer: {
    label: 'Viewer without edit',
    kind: 'issue',
    name: 'Verify the release checklist',
    media: true,
    meta: ['PROJ-34', 'High', 'Task'],
    canEdit: false,
  },
  project: {
    label: 'Project',
    kind: 'project',
    name: 'Blue Mountain Coffee Cooperative Portal',
    subtitle: 'BMC',
    media: true,
    status: { label: 'At risk', tone: 'warning' },
    meta: ['BMC', 'Lead: Aaliyah Richardson', 'Target: Q2 2026'],
    canEdit: true,
  },
  form: {
    label: 'Edit form',
    kind: 'form',
    name: 'PROJ-34',
    meta: [],
    canEdit: true,
  },
}

/** Built once at module scope: action icons travel through the phone registry. */
const icon = (component: React.ComponentType<{ 'aria-hidden'?: boolean }>) =>
  React.createElement(component, { 'aria-hidden': true })
const ICONS = {
  edit: icon(Pencil),
  archive: icon(ArchiveBox),
  delete: icon(Trash),
  comment: icon(ChatBubbleLeftIcon),
  assign: icon(UserPlus),
  issues: icon(ListBulletIcon),
  docs: icon(DocumentTextIcon),
  open: icon(ArrowTopRightOnSquareIcon),
}

function fixtureActions(spec: RecordFixture): PageAction[] {
  if (!spec.canEdit) return []
  const overlay = (
    key: string,
    label: string,
    actionIcon: PageAction['icon'],
    group: string,
    destructive = false
  ): PageAction => ({
    id: `fixture.${key}`,
    kind: 'overlay',
    overlay: `fixture.${key}`,
    label,
    icon: actionIcon,
    placement: 'overflow',
    group,
    ...(destructive ? { tone: 'destructive' as const } : {}),
  })
  return [
    {
      id: 'fixture.edit',
      kind: 'link',
      href: `${BASE}&record=form`,
      label: 'Edit',
      icon: ICONS.edit,
      placement: 'primary',
    },
    overlay(
      'archive',
      spec.archived ? 'Restore' : 'Archive',
      ICONS.archive,
      'lifecycle'
    ),
    overlay('delete', 'Delete', ICONS.delete, 'danger', true),
  ]
}

function fixtureQuickActions(spec: RecordFixture): PageAction[] {
  const link = (
    key: string,
    label: string,
    actionIcon: PageAction['icon']
  ): PageAction => ({
    id: `fixture.quick.${key}`,
    kind: 'link',
    href: `${BASE}&record=issue#${key}`,
    label,
    icon: actionIcon,
    placement: 'secondary',
  })
  return spec.kind === 'project'
    ? [
        link('issues', 'Issues', ICONS.issues),
        link('docs', 'Docs', ICONS.docs),
        link('open', 'Open site', ICONS.open),
      ]
    : [
        link('comment', 'Comment', ICONS.comment),
        link('assign', 'Assign', ICONS.assign),
      ]
}

/** Index of the record fixtures, in the gallery's chrome. */
export function RecordsSection() {
  return (
    <section aria-labelledby="records-heading" className="flex flex-col gap-4">
      <h2 id="records-heading" className="text-heading text-fg">
        Records
      </h2>
      <p className="text-fg-muted">
        Each fixture opens as a whole page with the phone shell. Add{' '}
        <code>&amp;menu=open</code> to open the record&apos;s menu on compact.
      </p>
      <ul className="ds-chip-row" aria-label="Record fixtures">
        {RECORD_FIXTURE_NAMES.map((name) => (
          <li key={name}>
            <Link href={`${BASE}&record=${name}`} className="ds-chip">
              {RECORD_FIXTURES[name].label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

const DOCK_TABS = [
  { key: 'home', label: 'Home', icon: 'dashboard' },
  { key: 'issues', label: 'Issues', icon: 'issues' },
  { key: 'projects', label: 'Projects', icon: 'projects' },
] as const

/** A record fixture as a whole page: phone top bar, record and dock. */
export function RecordFixturePage({
  fixture,
  menu,
}: {
  fixture: RecordFixtureName
  menu: 'open' | null
}) {
  const spec = RECORD_FIXTURES[fixture]

  React.useEffect(() => {
    if (menu !== 'open') return
    const timer = window.setTimeout(() => {
      document
        .querySelector<HTMLButtonElement>(
          '[data-slot="topbar-actions"] button[aria-label="More actions"]'
        )
        ?.click()
    }, 300)
    return () => window.clearTimeout(timer)
  }, [menu])

  return (
    <ActionCommandsProvider>
      <PhoneActionsRegistry>
        <PageChromeProvider>
          <div
            data-console-ds=""
            data-slot="record-fixture"
            data-fixture={fixture}
            className="bg-frame text-fg min-h-dvh"
          >
            <PhoneTopBar
              defaults={{
                config: spec.kind === 'form' ? 'form' : 'record',
                back: {
                  href: `${BASE}`,
                  label: spec.kind === 'project' ? 'Projects' : 'Issues',
                },
              }}
            />
            <main className="mx-auto flex max-w-(--console-page-max) flex-col gap-(--console-page-gap) px-(--console-page-pad-left) pt-(--console-page-pad-top) pb-(--console-dock-clearance)">
              {spec.kind === 'form' ? (
                <FixtureForm name={spec.name} />
              ) : (
                <FixtureRecord fixture={fixture} spec={spec} />
              )}
            </main>
            <PhoneDock
              tabs={DOCK_TABS.map((tab) => ({
                key: tab.key,
                href: '#',
                label: tab.label,
                title: tab.label,
                icon: <NavIcon icon={tab.icon} className="size-6 shrink-0" />,
                current:
                  tab.key === (spec.kind === 'project' ? 'projects' : 'issues'),
              }))}
              moreOpen={false}
              moreCurrent={false}
              onMore={() => {}}
            />
          </div>
        </PageChromeProvider>
      </PhoneActionsRegistry>
    </ActionCommandsProvider>
  )
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function FixtureRecord({
  fixture,
  spec,
}: {
  fixture: RecordFixtureName
  spec: RecordFixture
}) {
  const href = `${BASE}&record=${fixture}`
  const tabs =
    spec.kind === 'project'
      ? ['Overview', 'Issues', 'Plans', 'Docs', 'Releases', 'Settings']
      : ['Overview', 'Discussion', 'Activity', 'Files', 'Runs']

  return (
    <RecordDetail.Root>
      <RecordDetail.Header
        media={
          spec.media ? (
            <Avatar size="lg" className="size-full text-lg">
              <AvatarImage src={AVATAR_FIXTURE} alt="" />
              <AvatarFallback>{initials(spec.name)}</AvatarFallback>
            </Avatar>
          ) : undefined
        }
        title={spec.name}
        subtitle={spec.subtitle}
        status={spec.status ?? null}
        meta={spec.meta}
        actions={fixtureActions(spec)}
      />
      <RecordDetail.QuickActions actions={fixtureQuickActions(spec)} />
      <RecordDetail.Tabs
        tabs={tabs.map((label, index) => ({
          label,
          href: index === 0 ? href : `${href}&tab=${label.toLowerCase()}`,
          exact: index === 0,
        }))}
      />
      <RecordDetail.Content>
        {Array.from({ length: 8 }, (_, index) => (
          <section key={index} className="ds-card p-card">
            <h2 className="text-heading text-fg">Section {index + 1}</h2>
            <p className="text-fg-muted">
              Fixture content, long enough for the tabs to stick under the top
              bar when the page scrolls.
            </p>
          </section>
        ))}
      </RecordDetail.Content>
      <FixtureOverlays spec={spec} />
    </RecordDetail.Root>
  )
}

/** The confirmations the fixture's actions open by id. */
function FixtureOverlays({ spec }: { spec: RecordFixture }) {
  const confirm = (key: string, title: string, destructive = false) => (
    <FixtureConfirm
      key={key}
      id={`fixture.${key}`}
      title={title}
      destructive={destructive}
    />
  )
  if (!spec.canEdit) return null
  return (
    <>
      {confirm('archive', spec.archived ? 'Restore issue' : 'Archive issue')}
      {confirm('delete', 'Delete', true)}
    </>
  )
}

function FixtureConfirm({
  id,
  title,
  destructive,
}: {
  id: string
  title: string
  destructive: boolean
}) {
  const [open, setOpen] = useOverlayOpen(undefined, undefined)
  return (
    <Overlay
      id={id}
      intent="confirm"
      open={open}
      onOpenChange={setOpen}
      title={title}
      description="A gallery fixture: nothing is changed."
      submit={{
        label: 'Confirm',
        destructive,
        onSelect: () => setOpen(false),
      }}
    />
  )
}

/** An edit form with the adaptive form bar and the unsaved-changes guard. */
function FixtureForm({ name }: { name: string }) {
  const unsaved = useUnsavedChanges()
  const [error, setError] = React.useState<string | null>(null)
  const [displayName, setDisplayName] = React.useState(name)

  return (
    <>
      <PageChrome config="form" title={`Edit ${name}`} />
      <form
        noValidate
        data-slot="adaptive-form"
        aria-label="Edit issue"
        className="ds-card p-card flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!displayName.trim()) {
            setError('Title is required.')
            return
          }
          setError(null)
          unsaved.markClean()
        }}
        {...unsaved.formProps}
      >
        {[
          {
            id: 'fixture-name',
            label: 'Title',
            value: displayName,
            onChange: setDisplayName,
            autoComplete: 'off',
            invalid: Boolean(error) && !displayName.trim(),
          },
        ].map((field) => (
          <div key={field.id} className="space-y-1.5">
            <Label htmlFor={field.id}>{field.label}</Label>
            <Input
              id={field.id}
              value={field.value}
              autoComplete={field.autoComplete}
              enterKeyHint="next"
              aria-invalid={field.invalid || undefined}
              onChange={(event) => field.onChange(event.target.value)}
            />
          </div>
        ))}
        {[
          ['fixture-summary', 'Summary', 'text', 'off'],
          ['fixture-estimate', 'Estimate', 'text', 'off'],
          ['fixture-due', 'Due date', 'text', 'off'],
          ['fixture-owner-email', 'Owner email', 'email', 'email'],
        ].map(([id, label, type, autoComplete], index, all) => (
          <div key={id} className="space-y-1.5">
            <Label htmlFor={id}>{label}</Label>
            <Input
              id={id}
              type={type}
              inputMode={
                type === 'email' ? 'email' : type === 'tel' ? 'tel' : undefined
              }
              autoComplete={autoComplete}
              enterKeyHint={index === all.length - 1 ? 'done' : 'next'}
            />
          </div>
        ))}
        <FormActions cancelHref={`${BASE}&record=issue`} error={error} />
        {unsaved.prompt}
      </form>
    </>
  )
}
