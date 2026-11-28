'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { GlossaryTermEntry } from './glossary-matcher'

export type GlossaryContextValue = {
  projectId?: string | null
  glossaryHref?: string
  terms: readonly GlossaryTermEntry[]
}

const EMPTY_GLOSSARY: GlossaryContextValue = {
  projectId: null,
  glossaryHref: '/glossary',
  terms: [],
}

const GlossaryContext = createContext<GlossaryContextValue>(EMPTY_GLOSSARY)

export function GlossaryContextProvider({
  value,
  children,
}: {
  value: GlossaryContextValue
  children: ReactNode
}) {
  return (
    <GlossaryContext.Provider value={value}>
      {children}
    </GlossaryContext.Provider>
  )
}

export function useGlossaryContext(): GlossaryContextValue {
  return useContext(GlossaryContext)
}
