'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type {
  AgentRouteHealth,
  FleetStatus,
  Machine,
} from '@876/projects/contracts'

export type FleetFacts = {
  machines: readonly Machine[]
  /** Execution id to the reason the machine says it may be stopped. */
  stoppable: ReadonlyMap<string, string>
  routes: readonly AgentRouteHealth[]
}

const EMPTY: FleetFacts = { machines: [], stoppable: new Map(), routes: [] }
const FleetFactsContext = createContext<FleetFacts>(EMPTY)

export function factsOf(fleet: FleetStatus | null | undefined): FleetFacts {
  if (!fleet) return EMPTY
  const stoppable = new Map<string, string>()
  for (const machine of fleet.machines)
    for (const candidate of machine.stopCandidates)
      if (candidate.executionId)
        stoppable.set(candidate.executionId, candidate.reason)
  return {
    machines: fleet.machines,
    stoppable,
    routes: fleet.suspendedRoutes,
  }
}

/** What the live view knows about machines, so a session row can name its own. */
export function FleetFactsProvider({
  fleet,
  children,
}: {
  fleet: FleetStatus | null | undefined
  children: ReactNode
}) {
  const value = useMemo(() => factsOf(fleet), [fleet])
  return (
    <FleetFactsContext.Provider value={value}>
      {children}
    </FleetFactsContext.Provider>
  )
}

export const useFleetFacts = () => useContext(FleetFactsContext)
