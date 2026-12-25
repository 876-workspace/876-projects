import { countGroupConditions } from '@876/projects/views'

import type { ResourceViewController } from './use-resource-view'

/**
 * The only actions beside the title outside edit mode: they keep or drop
 * unsaved changes. Everything else lives in the view switcher (D01).
 */
export type HeadingAction =
  | 'clear'
  | 'save-as-view'
  | 'discard'
  | 'save-as-new'
  | 'save-changes'
  | 'reload-latest'

export type HeadingState = {
  kind:
    | 'standard'
    | 'standard-filtered'
    | 'saved'
    | 'saved-readonly'
    | 'modified'
    | 'modified-readonly'
    | 'editing'
  commitActions: readonly HeadingAction[]
  conditionCount: number
  unavailable: boolean
  conflict: boolean
  sharedBy: string | null
}

type HeadingController = Pick<
  ResourceViewController,
  | 'activeFilter'
  | 'activeSavedView'
  | 'isModified'
  | 'conflict'
  | 'viewEditor'
  | 'unavailableViewRef'
>

/** What the heading shows and offers. It grants nothing; the API checks each call. */
export function deriveHeadingState(
  view: HeadingController,
  savedViewsAvailable = true
): HeadingState {
  const conditionCount = view.activeFilter
    ? countGroupConditions(view.activeFilter)
    : 0
  const active = view.activeSavedView
  const common = {
    conditionCount,
    unavailable: Boolean(view.unavailableViewRef),
    conflict: view.conflict,
    sharedBy: active?.canEdit ? null : (active?.ownerName ?? null),
  }
  // A lost save leaves the editor, so the two ways on are the only ones shown.
  if (view.viewEditor && savedViewsAvailable && !view.conflict)
    return { ...common, kind: 'editing', commitActions: [] }
  if (!active)
    return conditionCount
      ? {
          ...common,
          kind: 'standard-filtered',
          commitActions: savedViewsAvailable
            ? ['save-as-view', 'clear']
            : ['clear'],
        }
      : { ...common, kind: 'standard', commitActions: [] }
  const canEdit = savedViewsAvailable && active.canEdit
  if (savedViewsAvailable && view.conflict)
    return {
      ...common,
      kind: canEdit ? 'modified' : 'modified-readonly',
      commitActions: ['reload-latest', 'save-as-new'],
    }
  if (view.isModified)
    return {
      ...common,
      kind: canEdit ? 'modified' : 'modified-readonly',
      commitActions: canEdit
        ? ['save-changes', 'discard']
        : savedViewsAvailable
          ? ['save-as-new', 'discard']
          : ['discard'],
    }
  return {
    ...common,
    kind: canEdit ? 'saved' : 'saved-readonly',
    commitActions: [],
  }
}

export const HEADING_ACTION_LABELS: Record<HeadingAction, string> = {
  clear: 'Clear',
  'save-as-view': 'Save as view',
  discard: 'Discard',
  'save-as-new': 'Save as new',
  'save-changes': 'Save',
  'reload-latest': 'Reload latest',
}
