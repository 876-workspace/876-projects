'use client'

import { createElement, useState, type ComponentProps } from 'react'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { useRouter } from 'next/navigation'
import { createIssueFilter, type SavedView } from '@876/projects/contracts'

import {
  CheckCircleIcon,
  Lock,
  Pencil,
  Plus,
  Share2,
  Trash,
} from '@/components/ui/icons'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'
import { ViewHeading, type ViewHeadingProps } from '@/design-system/data/view-heading'
import { IssueFilterBar } from '@/features/projects/components/issue-filter-bar'

import { useSavedViewActions } from './use-saved-view-actions'

const VIEW_ICONS = {
  save: createElement(Plus, { 'aria-hidden': true }),
  rename: createElement(Pencil, { 'aria-hidden': true }),
  share: createElement(Share2, { 'aria-hidden': true }),
  personal: createElement(Lock, { 'aria-hidden': true }),
  delete: createElement(Trash, { 'aria-hidden': true }),
}

function viewCommand(
  name: string,
  label: string,
  icon: keyof typeof VIEW_ICONS
): PageAction {
  const command = `workspace-issues.view.${name}`
  return {
    id: command,
    kind: 'command',
    command,
    label,
    icon: VIEW_ICONS[icon],
    placement: 'overflow',
    group: 'views',
  }
}

type WorkspacePanel = 'create' | 'rename'

export function WorkspaceIssueFilterBar({
  heading,
  toolbar,
  snapshot,
  view,
  canEdit,
}: {
  heading: Omit<ViewHeadingProps, 'titleDropdown'>
  toolbar: ComponentProps<typeof IssueFilterBar>
  snapshot: {
    filters?: ComponentProps<typeof IssueFilterBar>['filter']
    display?: SavedView['display']
  } | null
  view?: Pick<SavedView, 'id' | 'name' | 'visibility'>
  canEdit: boolean
}) {
  const router = useRouter()
  const [panel, setPanel] = useState<WorkspacePanel | null>(null)
  const actions = useSavedViewActions({
    payload: {
      subjectType: 'issue',
      scopeType: 'tenant',
      filters: snapshot?.filters ?? createIssueFilter(),
      display: snapshot?.display ?? { layout: 'list', groupBy: 'none' },
    },
    activeViewId: view?.id,
    onCreated: (created) =>
      router.push(`/issues?view=${encodeURIComponent(created.id)}`),
    onDeleted: () => router.push('/issues'),
    validateCreate: () =>
      snapshot
        ? null
        : 'Remove search, archived or unsupported filters before saving this view.',
  })

  function closePanel() {
    if (actions.creating) actions.cancelCreate()
    if (actions.editingViewId) actions.cancelRename()
    setPanel(null)
  }

  function show(next: WorkspacePanel) {
    if (actions.creating) actions.cancelCreate()
    if (actions.editingViewId) actions.cancelRename()
    if (next === 'create') actions.startCreate()
    if (next === 'rename' && view) actions.startRename(view)
    setPanel(next)
  }

  const viewActions: PageAction[] = []
  if (canEdit) {
    viewActions.push(
      viewCommand(
        'save',
        view ? 'Save as new view' : 'Save view',
        'save'
      )
    )
  }
  if (canEdit && view) {
    viewActions.push(
      viewCommand('rename', 'Rename view', 'rename'),
      view.visibility === 'shared'
        ? viewCommand('visibility', 'Make personal', 'personal')
        : viewCommand('visibility', 'Share with team', 'share'),
      {
        ...viewCommand('delete', 'Delete view', 'delete'),
        tone: 'destructive',
        group: 'danger',
      }
    )
  }

  useActionCommands({
    'workspace-issues.view.save': () => show('create'),
    'workspace-issues.view.rename': () => {
      if (view) show('rename')
    },
    'workspace-issues.view.visibility': () => {
      if (!view) return
      closePanel()
      void actions.handleToggleVisibility(view)
    },
    'workspace-issues.view.delete': () => {
      if (!view) return
      closePanel()
      void actions.handleDelete(view.id)
    },
  })

  const primary =
    toolbar.primaryLabel && toolbar.primaryHref
      ? newAction('issues', toolbar.primaryHref, toolbar.primaryLabel)
      : null

  return (
    <>
      <PageHeader.Root>
        <PageHeader.Title>
          <ViewHeading {...heading} titleDropdown />
        </PageHeader.Title>
        <PageHeader.Actions actions={[...(primary ? [primary] : []), ...viewActions]} />
        <PageHeader.Controls>
          <IssueFilterBar
            {...toolbar}
            title={undefined}
            titleView={undefined}
            primaryLabel={undefined}
            primaryHref={undefined}
          />
        </PageHeader.Controls>
      </PageHeader.Root>

      {panel === 'rename' && view ? (
        <div className="border-line bg-card mb-4 flex flex-wrap items-center gap-2 rounded-xl border p-3">
          <Input
            aria-label="Rename saved view"
            value={actions.renamedTitle}
            onChange={(event) => actions.setRenamedTitle(event.target.value)}
            className="w-56"
            autoFocus
          />
          <Button
            size="sm"
            onClick={() => {
              void actions.handleRename(view.id).then((ok) => {
                if (ok) setPanel(null)
              })
            }}
            disabled={actions.busy || !actions.renamedTitle.trim()}
            aria-label="Confirm rename"
          >
            <CheckCircleIcon className="size-3.5" />
            Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              actions.cancelRename()
              setPanel(null)
            }}
          >
            Cancel
          </Button>
          {actions.error ? (
            <span role="alert" className="text-bad-fg text-xs">
              {actions.error}
            </span>
          ) : null}
        </div>
      ) : null}

      {panel === 'create' ? (
        <form
          onSubmit={(event) => {
            void actions.handleCreate(event).then((ok) => {
              if (ok) setPanel(null)
            })
          }}
          className="border-line bg-card mb-4 flex flex-wrap items-end gap-3 rounded-xl border p-4"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="workspace-view-name" className="text-caption text-fg-muted">
              View Name
            </label>
            <Input
              id="workspace-view-name"
              placeholder="e.g. High priority bugs"
              value={actions.newViewName}
              onChange={(event) => actions.setNewViewName(event.target.value)}
              className="w-52"
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="workspace-view-vis" className="text-caption text-fg-muted">
              Visibility
            </label>
            <NativeSelect
              id="workspace-view-vis"
              value={actions.newViewVisibility}
              onChange={(event) =>
                actions.setNewViewVisibility(
                  event.target.value as 'personal' | 'shared'
                )
              }
            >
              <option value="personal">Personal (only me)</option>
              <option value="shared">Shared (entire team)</option>
            </NativeSelect>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={
                actions.busy ||
                !actions.newViewName.trim() ||
                (actions.creating && !snapshot)
              }
            >
              Save
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                actions.cancelCreate()
                setPanel(null)
              }}
            >
              Cancel
            </Button>
          </div>
          {!snapshot ? (
            <span role="alert" className="text-bad-fg text-xs">
              Remove search, archived or unsupported filters before saving this
              view.
            </span>
          ) : null}
          {actions.createError ? (
            <span role="alert" className="text-bad-fg text-xs">
              {actions.createError}
            </span>
          ) : null}
        </form>
      ) : null}
    </>
  )
}
