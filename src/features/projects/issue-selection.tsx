'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react'

export type IssueSelectionState = {
  highlightedId: string | null
  selectedIds: ReadonlySet<string>
  anchorId: string | null
}

export type IssueSelectionAction =
  | { type: 'toggle'; id: string }
  | { type: 'select-range'; toId: string; orderedIds: readonly string[] }
  | { type: 'select-all'; orderedIds: readonly string[] }
  | { type: 'clear' }
  | { type: 'highlight'; id: string | null }
  | { type: 'prune'; orderedIds: readonly string[] }

export function createIssueSelectionState(): IssueSelectionState {
  return {
    highlightedId: null,
    selectedIds: new Set<string>(),
    anchorId: null,
  }
}

export function issueSelectionReducer(
  state: IssueSelectionState,
  action: IssueSelectionAction
): IssueSelectionState {
  switch (action.type) {
    case 'toggle': {
      const selectedIds = new Set(state.selectedIds)
      if (selectedIds.has(action.id)) selectedIds.delete(action.id)
      else selectedIds.add(action.id)
      return {
        highlightedId: action.id,
        selectedIds,
        anchorId: action.id,
      }
    }
    case 'select-range': {
      const toIndex = action.orderedIds.indexOf(action.toId)
      if (toIndex === -1) return state
      const anchorId =
        state.anchorId ??
        (state.highlightedId && action.orderedIds.includes(state.highlightedId)
          ? state.highlightedId
          : null)
      const anchorIndex = anchorId ? action.orderedIds.indexOf(anchorId) : -1
      if (anchorIndex === -1) {
        return {
          highlightedId: action.toId,
          selectedIds: new Set([action.toId]),
          anchorId: action.toId,
        }
      }
      const start = Math.min(anchorIndex, toIndex)
      const end = Math.max(anchorIndex, toIndex)
      return {
        highlightedId: action.toId,
        selectedIds: new Set(action.orderedIds.slice(start, end + 1)),
        anchorId,
      }
    }
    case 'select-all': {
      const ids = new Set(action.orderedIds)
      return {
        highlightedId:
          state.highlightedId && ids.has(state.highlightedId)
            ? state.highlightedId
            : (action.orderedIds[0] ?? null),
        selectedIds: ids,
        anchorId: action.orderedIds[0] ?? null,
      }
    }
    case 'clear':
      return createIssueSelectionState()
    case 'highlight':
      return { ...state, highlightedId: action.id }
    case 'prune': {
      const visible = new Set(action.orderedIds)
      const selectedIds = new Set<string>()
      let selectionChanged = false
      for (const id of state.selectedIds) {
        if (visible.has(id)) selectedIds.add(id)
        else selectionChanged = true
      }
      const anchorId =
        state.anchorId && visible.has(state.anchorId) ? state.anchorId : null
      const highlightedId =
        state.highlightedId && visible.has(state.highlightedId)
          ? state.highlightedId
          : null
      if (
        !selectionChanged &&
        anchorId === state.anchorId &&
        highlightedId === state.highlightedId
      )
        return state
      return {
        highlightedId,
        selectedIds: selectionChanged ? selectedIds : state.selectedIds,
        anchorId,
      }
    }
  }
}

export type IssueSelection = IssueSelectionState & {
  visibleIds: readonly string[]
  toggle: (id: string) => void
  selectRange: (toId: string, orderedIds: readonly string[]) => void
  selectAll: (orderedIds: readonly string[]) => void
  clear: () => void
  highlight: (id: string | null) => void
}

const IssueSelectionContext = createContext<IssueSelection | null>(null)

/**
 * Owns selection for one visible issue result set. `visibleIds` is the list
 * currently on screen; anything selected that leaves it is pruned.
 */
export function IssueSelectionProvider({
  children,
  visibleIds,
}: {
  children: ReactNode
  visibleIds: readonly string[]
}) {
  const [state, dispatch] = useReducer(
    issueSelectionReducer,
    undefined,
    createIssueSelectionState
  )
  const visibleKey = visibleIds.join('\u0000')

  useEffect(() => {
    dispatch({
      type: 'prune',
      orderedIds: visibleKey === '' ? [] : visibleKey.split('\u0000'),
    })
  }, [visibleKey])

  const toggle = useCallback(
    (id: string) => dispatch({ type: 'toggle', id }),
    []
  )
  const selectRange = useCallback(
    (toId: string, orderedIds: readonly string[]) =>
      dispatch({ type: 'select-range', toId, orderedIds }),
    []
  )
  const selectAll = useCallback(
    (orderedIds: readonly string[]) =>
      dispatch({ type: 'select-all', orderedIds }),
    []
  )
  const clear = useCallback(() => dispatch({ type: 'clear' }), [])
  const highlight = useCallback(
    (id: string | null) => dispatch({ type: 'highlight', id }),
    []
  )

  const value = useMemo<IssueSelection>(
    () => ({
      ...state,
      visibleIds,
      toggle,
      selectRange,
      selectAll,
      clear,
      highlight,
    }),
    [state, visibleIds, toggle, selectRange, selectAll, clear, highlight]
  )

  return (
    <IssueSelectionContext.Provider value={value}>
      {children}
    </IssueSelectionContext.Provider>
  )
}

export function useIssueSelection(): IssueSelection {
  const selection = useContext(IssueSelectionContext)
  if (!selection)
    throw new Error(
      'useIssueSelection must be used inside an IssueSelectionProvider'
    )
  return selection
}

/** Tables render outside a provider on routes that do not support selection. */
export function useIssueSelectionOptional(): IssueSelection | null {
  return useContext(IssueSelectionContext)
}
