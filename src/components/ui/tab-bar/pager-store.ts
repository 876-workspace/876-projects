/**
 * Shared state between an icon tab bar and the pager under it. The bar
 * registers its tab keys; the pager reports a swipe's fractional position so
 * the bar's indicator tracks the finger, and either side marks a tab as
 * pending while the app navigates to it.
 */
export type TabPagerSnapshot = {
  /** The tab keys in the order the bar shows them. */
  keys: readonly string[]
  /** A swipe in progress, as a fractional tab index; null when idle. */
  position: number | null
  /** The tab being navigated to, shown as active until it is current. */
  pending: number | null
}

export type TabPagerStore = {
  getSnapshot(): TabPagerSnapshot
  subscribe(listener: () => void): () => void
  setKeys(keys: readonly string[]): void
  setPosition(position: number | null): void
  setPending(pending: number | null): void
  /** Called by the bar just before a tap navigates, so the pager can keep a picture of the old panel to slide out. */
  willNavigate(target: number): void
  /** The pager listens for `willNavigate`; returns the unsubscribe. */
  listenWillNavigate(listener: (target: number) => void): () => void
  /** Ids that tie the tab list to the panel for assistive technology. */
  ids: { tabList: string; panel: string }
}

const EMPTY: TabPagerSnapshot = { keys: [], position: null, pending: null }

export function createTabPagerStore(ids: TabPagerStore['ids']): TabPagerStore {
  let snapshot = EMPTY
  let willNavigateListener: ((target: number) => void) | null = null
  const listeners = new Set<() => void>()
  const update = (next: Partial<TabPagerSnapshot>) => {
    const merged = { ...snapshot, ...next }
    if (
      merged.position === snapshot.position &&
      merged.pending === snapshot.pending &&
      sameList(merged.keys, snapshot.keys)
    )
      return
    snapshot = merged
    for (const listener of listeners) listener()
  }

  return {
    ids,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setKeys: (keys) => update({ keys }),
    setPosition: (position) => update({ position }),
    setPending: (pending) => update({ pending }),
    willNavigate(target) {
      willNavigateListener?.(target)
      update({ pending: target, position: null })
    },
    listenWillNavigate(listener) {
      willNavigateListener = listener
      return () => {
        if (willNavigateListener === listener) willNavigateListener = null
      }
    },
  }
}

export function emptyTabPagerSnapshot(): TabPagerSnapshot {
  return EMPTY
}

function sameList(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((value, i) => value === b[i])
}
