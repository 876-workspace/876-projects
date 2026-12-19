'use client'

import * as React from 'react'

import { useSizeClass } from '../environment/use-size-class'

type DockHostValue = {
  /** Where docked panels render. */
  container: HTMLElement | null
  /** Counts a docked panel while it is open. */
  register: () => () => void
}

const DockHostContext = React.createContext<DockHostValue | null>(null)

/** The DockHost a docked overlay renders into, when there is one. */
export function useDockHost(): DockHostValue | null {
  return React.useContext(DockHostContext)
}

/**
 * The right-hand region on desktop (D04): today's widget rail and, when
 * open, docked inspectors (Phase 2's `docked` presentation renders here
 * instead of in place). One panel is visible at a time and the newest wins;
 * while one is open the rail steps aside. Each panel declares its width
 * (`dockedWidth`) from tokens. Below expanded it renders only its children's
 * provider, so a docked overlay falls back to rendering in place.
 */
export function DockHost({
  rail,
  children,
}: {
  /** The widget rail, shown when no panel is open. */
  rail?: React.ReactNode
  /** The page column; docked overlays inside it find this host. */
  children: React.ReactNode
}) {
  const size = useSizeClass()
  const [container, setContainer] = React.useState<HTMLElement | null>(null)
  const [panels, setPanels] = React.useState(0)
  const register = React.useCallback(() => {
    setPanels((count) => count + 1)
    return () => setPanels((count) => count - 1)
  }, [])
  const expanded = size === 'expanded'
  const value = React.useMemo(
    () => ({ container: expanded ? container : null, register }),
    [expanded, container, register]
  )

  return (
    <DockHostContext.Provider value={value}>
      {children}
      {expanded ? (
        <div
          data-slot="dock-host"
          data-console-ds=""
          data-panels={panels}
          className="ds-dock-host"
        >
          <div ref={setContainer} className="ds-dock-host-panels" />
          {panels === 0 ? rail : null}
        </div>
      ) : (
        rail
      )}
    </DockHostContext.Provider>
  )
}
