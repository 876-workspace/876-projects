'use client'

import * as React from 'react'

import { useUnsavedChanges } from './use-unsaved-changes'

/**
 * The unsaved-changes guard for an editor that is not a `<form>`, such as a
 * comment box: it is on while `dirty`, and off again once the text is sent or
 * cleared. Render `prompt` once; `requestLeave` guards a Cancel button.
 */
export function useDraftGuard(dirty: boolean) {
  const unsaved = useUnsavedChanges()
  const { markDirty, markClean } = unsaved
  React.useEffect(() => {
    if (dirty) markDirty()
    else markClean()
  }, [dirty, markDirty, markClean])
  return unsaved
}
