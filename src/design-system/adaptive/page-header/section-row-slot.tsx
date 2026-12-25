'use client'

import * as React from 'react'

/**
 * Where the phone's section chip row goes. Page headers and titles render an
 * empty `SectionRowSlot` after themselves, on the server and the client alike,
 * and the row is portalled into one of them. Nothing is ever inserted into a
 * React-managed tree by hand, which would break hydration.
 */

type Register = (node: HTMLElement) => () => void

const RegisterContext = React.createContext<Register | undefined>(undefined)
const HostsContext = React.createContext<readonly HTMLElement[]>([])

export function SectionRowHostProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [hosts, setHosts] = React.useState<readonly HTMLElement[]>([])
  // A ref callback: it runs only once the slot's own tree has hydrated, so a
  // row portalled into a registered slot cannot cause a mismatch.
  const register = React.useCallback<Register>((node) => {
    setHosts((current) => [...current, node])
    return () => setHosts((current) => current.filter((host) => host !== node))
  }, [])

  return (
    <RegisterContext.Provider value={register}>
      <HostsContext.Provider value={hosts}>{children}</HostsContext.Provider>
    </RegisterContext.Provider>
  )
}

/** The slots now mounted and hydrated. */
export function useSectionRowHosts(): readonly HTMLElement[] {
  return React.useContext(HostsContext)
}

/** An empty slot takes no box, so it adds no gap to the page. */
export function SectionRowSlot() {
  const register = React.useContext(RegisterContext)
  const ref = React.useCallback(
    (node: HTMLDivElement | null) =>
      node && register ? register(node) : undefined,
    [register]
  )
  return <div ref={ref} data-slot="section-row-host" className="empty:hidden" />
}
