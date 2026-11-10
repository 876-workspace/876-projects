'use client'

import { createContext, useContext } from 'react'

export type DecisionContextValue = { projectId?: string }

const DecisionContext = createContext<DecisionContextValue>({})

export const DecisionContextProvider = DecisionContext.Provider

export function useDecisionContext(): DecisionContextValue {
  return useContext(DecisionContext)
}
