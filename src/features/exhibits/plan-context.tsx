'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { PlanFeedback } from '@876/projects/contracts'

export type ExhibitPlanContextValue = {
  projectId?: string
  planId?: string
  revisionId?: string
  currentUserId?: string
  feedback?: PlanFeedback[]
  onFeedbackSaved?: (feedback: PlanFeedback) => void
}

export const ExhibitPlanContext = createContext<ExhibitPlanContextValue | null>(
  null
)

export function ExhibitPlanProvider({
  value,
  children,
}: {
  value: ExhibitPlanContextValue | null
  children: ReactNode
}) {
  return (
    <ExhibitPlanContext.Provider value={value}>
      {children}
    </ExhibitPlanContext.Provider>
  )
}

export function useExhibitPlan(): ExhibitPlanContextValue | null {
  return useContext(ExhibitPlanContext)
}

export const PlanContext = ExhibitPlanContext
export const PlanContextProvider = ExhibitPlanProvider
export const usePlanContext = useExhibitPlan
