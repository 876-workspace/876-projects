'use client'

import * as React from 'react'
import { LIST_VIEW_NAME_MAX } from '@876/projects/list-views'

import type { ResourceViewController } from '@/components/ui/views/use-resource-view'
import {
  deriveHeadingState,
  HEADING_ACTION_LABELS,
  type HeadingAction,
} from '@/components/ui/views/view-heading-state'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'

import { ViewDisplayMenu } from './view-display-menu'
import { ViewFilterPill } from './view-filter-pill'
import { ViewSharingPicker } from './view-sharing-picker'

const STATUS_CLASS = 'text-caption text-fg-muted'
const CONFLICT_TEXT =
  'This view changed since you opened it. Reload latest or save your changes as a new view.'

/**
 * The list header around the view title. Outside edit mode it shows the title
 * and what can be done with unsaved changes. New view and Edit filters turn the
 * header itself into the editor: name, Filter, Display, sharing, Cancel, Save.
 * The API still decides who may save.
 */
export function ViewHeadingEditor({
  view,
  available,
  title,
}: {
  view: ResourceViewController
  /** False when saved views cannot be loaded. */
  available: boolean
  title: React.ReactNode
}) {
  const state = deriveHeadingState(view, available)
  React.useEffect(() => {
    if (!view.hasUnpersistedDraft) return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    const confirmLink = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return
      if (!(event.target instanceof Element)) return
      const link = event.target.closest('a[href]')
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target === '_blank' ||
        link.hasAttribute('download') ||
        link.href === window.location.href
      )
        return
      const href = new URL(link.href)
      // A fragment jump does not discard local state.
      if (
        href.origin === window.location.origin &&
        href.pathname === window.location.pathname &&
        href.search === window.location.search
      )
        return
      if (
        !window.confirm(
          'Leave this view without saving changes that are not in the link?'
        )
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', confirmLink, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('click', confirmLink, true)
    }
  }, [view.hasUnpersistedDraft])
  const run: Record<HeadingAction, () => void> = {
    clear: () => view.setFilter(undefined),
    'save-as-view': view.startCreatingView,
    discard: view.discardChanges,
    'save-as-new': view.startCreatingView,
    'save-changes': () => void view.saveActiveView(),
    'reload-latest': view.reloadAfterConflict,
  }
  const pills = (
    <div data-slot="view-heading-pills" className="flex items-center gap-2">
      <ViewFilterPill view={view} />
      <ViewDisplayMenu view={view} />
    </div>
  )

  if (state.kind === 'editing' && view.viewEditor) {
    const editor = view.viewEditor
    return (
      <div
        data-slot="view-heading-editor"
        data-state="editing"
        className="flex min-w-0 flex-1 flex-col gap-2"
      >
        <Input
          aria-label="View name"
          placeholder="View name"
          autoFocus
          maxLength={LIST_VIEW_NAME_MAX}
          value={editor.name}
          className="text-title! h-auto w-full max-w-xl rounded-none border-0 border-b border-transparent bg-transparent px-0 py-0.5 shadow-none focus-visible:border-(--console-focus) focus-visible:ring-0"
          onChange={(event) => view.setEditorName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && view.editorCanSave) {
              event.preventDefault()
              void view.saveEditor()
            }
          }}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {pills}
          <div className="ms-auto flex items-center gap-2">
            {editor.scope ? (
              <NativeSelect
                size="sm"
                aria-label="Save this view in"
                value={editor.scope}
                disabled={view.pending}
                onChange={(event) =>
                  view.setEditorScope(
                    event.target.value === 'workspace' ? 'workspace' : 'project'
                  )
                }
              >
                <option value="project">In this project</option>
                <option value="workspace">In the workspace</option>
              </NativeSelect>
            ) : null}
            <ViewSharingPicker
              value={editor.visibility}
              disabled={view.pending}
              onChange={view.setEditorVisibility}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={view.cancelEditing}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!view.editorCanSave}
              onClick={() => void view.saveEditor()}
            >
              Save
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const status =
    state.kind === 'standard-filtered'
      ? `${state.conditionCount} ${state.conditionCount === 1 ? 'filter' : 'filters'}`
      : state.commitActions.length
        ? 'Unsaved changes'
        : null
  return (
    <div
      data-slot="view-heading-editor"
      data-state={state.kind}
      className="flex min-w-0 flex-col gap-2"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {title}
        {status ? (
          <span
            data-slot="view-heading-status"
            className={`inline-flex items-center gap-2 ${STATUS_CLASS}`}
          >
            <span>{status}</span>
            {state.commitActions.map((action) => (
              <Button
                key={action}
                type="button"
                variant="link"
                size="sm"
                disabled={view.pending}
                onClick={run[action]}
              >
                {HEADING_ACTION_LABELS[action]}
              </Button>
            ))}
          </span>
        ) : null}
      </div>
      {state.sharedBy ? (
        <p className={STATUS_CLASS}>Shared by {state.sharedBy}</p>
      ) : null}
      {state.unavailable ? (
        <p className={STATUS_CLASS} role="status">
          That view isn’t available. Showing the default view.
        </p>
      ) : null}
      {state.conflict ? (
        <p className={STATUS_CLASS} role="alert">
          {CONFLICT_TEXT}
        </p>
      ) : null}
    </div>
  )
}
