'use client'

import type { RichDoc } from '@876/projects/richdoc'
import { resolveExhibit } from '@876/projects/exhibits'
import {
  Component,
  Suspense,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'

import { useReaderEnhancements } from '../richdoc/use-reader-enhancements.js'
import { BLOCK_VIEWS, UPGRADEABLE_TYPES, isUpgradeable } from './registry.js'
import {
  ExhibitPlanProvider,
  useExhibitPlan,
  type ExhibitPlanContextValue,
} from './plan-context.js'

const HOST_SELECTOR = UPGRADEABLE_TYPES.map(
  (type) => `.rd-doc > [data-block="${type}"][id]`
).join(', ')
const MOUNT_SELECTOR = '[data-upgrade-for]'

/**
 * Restores the static block when the upgraded view throws, whether from a
 * renderer bug or a chunk that failed to load.
 */
class UpgradeBoundary extends Component<
  { onFail: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Swaps visibility only once the view has really rendered. */
function Ready({ host, children }: { host: HTMLElement; children: ReactNode }) {
  useLayoutEffect(() => {
    host.setAttribute('data-upgraded', 'true')
    return () => host.removeAttribute('data-upgraded')
  }, [host])
  return children
}

/**
 * Upgrades static reader blocks to richer React views without touching the
 * static markup. A mount point is inserted after each upgradeable block; the
 * static block stays in place (hidden only once the view has rendered), so a
 * missing chunk, a thrown error or disabled JavaScript all leave the original
 * readable. Views render from the validated `value`, never from the DOM, and
 * each type's code loads on first use.
 */
export function BlockEnhancer({
  value,
  children,
  planContext: explicitPlanContext,
}: {
  value: RichDoc
  children: React.ReactNode
  planContext?: ExhibitPlanContextValue | null
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const ambientPlanContext = useExhibitPlan()
  const activePlanContext = explicitPlanContext ?? ambientPlanContext
  const blocks = useMemo(
    () => new Map(value.blocks.map((block) => [`rd-${block.id}`, block])),
    [value]
  )

  // Mount points must exist before the shared hook scans for them, and be
  // recreated whenever the reader replaces its HTML.
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    for (const host of root.querySelectorAll<HTMLElement>(HOST_SELECTOR)) {
      const next = host.nextElementSibling
      if (next?.getAttribute('data-upgrade-for') === host.id) continue
      const mount = document.createElement('div')
      mount.className = 'rd-upgrade'
      mount.setAttribute('data-upgrade-for', host.id)
      host.after(mount)
    }
  }, [value])

  const render = useCallback(
    (mount: HTMLElement) => {
      const hostId = mount.getAttribute('data-upgrade-for') ?? ''
      const host = mount.previousElementSibling as HTMLElement | null
      const block = blocks.get(hostId)
      if (!block || !host || host.id !== hostId || !isUpgradeable(block.type))
        return null
      const resolved = block.type === 'exhibit' ? resolveExhibit(block) : null
      if (block.type === 'exhibit' && !resolved) return null
      const View = BLOCK_VIEWS[block.type]
      return (
        <UpgradeBoundary
          key={block.id}
          onFail={() => host.removeAttribute('data-upgraded')}
        >
          <Suspense fallback={null}>
            <Ready host={host}>
              <ExhibitPlanProvider value={activePlanContext}>
                <View
                  data={
                    block.type === 'exhibit' && resolved
                      ? { ...block.data, data: resolved.data }
                      : block.data
                  }
                  blockId={block.id}
                />
              </ExhibitPlanProvider>
            </Ready>
          </Suspense>
        </UpgradeBoundary>
      )
    },
    [blocks, activePlanContext]
  )
  useReaderEnhancements(rootRef, MOUNT_SELECTOR, render)

  return <div ref={rootRef}>{children}</div>
}
