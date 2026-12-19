/**
 * Lets a page action of `kind: 'overlay'` open an `Overlay` by its id without
 * holding a reference to it. Each mounted `Overlay` listens for its own id;
 * `openOverlay` asks the most recently mounted listener to open.
 */
type Listener = () => void

const listeners = new Map<string, Listener[]>()
const watchers = new Set<() => void>()
let version = 0

function notify() {
  version += 1
  for (const watcher of watchers) watcher()
}

/** Changes whenever an overlay starts or stops listening. */
export function overlayRegistryVersion(): number {
  return version
}

export function listenForOverlay(id: string, open: Listener): () => void {
  const list = listeners.get(id) ?? []
  listeners.set(id, [...list, open])
  notify()
  return () => {
    const next = (listeners.get(id) ?? []).filter((entry) => entry !== open)
    if (next.length) listeners.set(id, next)
    else listeners.delete(id)
    notify()
  }
}

/** Opens the mounted overlay with this id; false when none is mounted. */
export function openOverlay(id: string): boolean {
  const list = listeners.get(id)
  const open = list?.[list.length - 1]
  if (!open) return false
  open()
  return true
}

export function isOverlayMounted(id: string): boolean {
  return listeners.has(id)
}

export function subscribeOverlayRegistry(watcher: () => void): () => void {
  watchers.add(watcher)
  return () => {
    watchers.delete(watcher)
  }
}
