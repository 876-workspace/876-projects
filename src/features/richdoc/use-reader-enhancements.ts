import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

/** Keep roots attached to stable static hosts across reader refreshes. */
export function useReaderEnhancements(
  container: RefObject<HTMLDivElement | null>,
  selector: string,
  render: (host: HTMLElement) => ReactNode
) {
  const state = useRef({ roots: new Map<HTMLElement, Root>(), generation: 0 })
  useEffect(() => {
    const registry = state.current
    const current = ++registry.generation
    const hosts = new Set(
      container.current?.querySelectorAll<HTMLElement>(selector)
    )
    for (const [host, root] of registry.roots) {
      if (hosts.has(host)) continue
      registry.roots.delete(host)
      queueMicrotask(() => root.unmount())
    }
    for (const host of hosts) {
      let root = registry.roots.get(host)
      if (!root) {
        root = createRoot(host)
        registry.roots.set(host, root)
      }
      root.render(render(host))
    }
    return () => {
      // React may immediately set up this effect again (including StrictMode).
      // Only tear down roots if this remains the final cleanup.
      queueMicrotask(() => {
        if (registry.generation !== current) return
        for (const root of registry.roots.values()) root.unmount()
        registry.roots.clear()
      })
    }
  }, [container, selector, render])
}
