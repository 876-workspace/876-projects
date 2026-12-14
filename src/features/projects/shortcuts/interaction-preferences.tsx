'use client'

import { createContext, useContext, type ReactNode } from 'react'
import {
  DEFAULT_INTERACTION_PREFERENCES,
  type InteractionPreferences,
} from '@876/projects/preferences'

const InteractionContext = createContext<InteractionPreferences>(
  DEFAULT_INTERACTION_PREFERENCES
)

export function InteractionPreferencesProvider({
  settings,
  children,
}: {
  settings: InteractionPreferences
  children: ReactNode
}) {
  return (
    <InteractionContext.Provider value={settings}>
      {children}
    </InteractionContext.Provider>
  )
}

export function useInteractionPreferences() {
  return useContext(InteractionContext)
}

export function isCommentSendKey(
  event: KeyboardEvent,
  mode: InteractionPreferences['commentSend']
) {
  if (
    mode === 'button' ||
    event.defaultPrevented ||
    event.key !== 'Enter' ||
    event.repeat ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.altKey ||
    event.shiftKey
  )
    return false
  return mode === 'modifier'
    ? event.ctrlKey || event.metaKey
    : !event.ctrlKey && !event.metaKey
}
