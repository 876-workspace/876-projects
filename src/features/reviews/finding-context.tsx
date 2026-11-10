'use client'

import { createContext, useContext } from 'react'
import type { ReviewFinding } from '@876/projects/reviews'

export type FindingContextValue = {
  /** Findings of the Execution being shown; labels resolve inside them. */
  findings: ReviewFinding[]
  /** False when the viewer cannot read findings: chips render as plain text. */
  canRead: boolean
}

const FindingContext = createContext<FindingContextValue>({
  findings: [],
  canRead: false,
})

export const FindingContextProvider = FindingContext.Provider

export function useFindingContext(): FindingContextValue {
  return useContext(FindingContext)
}
