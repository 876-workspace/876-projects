'use client'

import * as React from 'react'

import { useUnsavedChanges } from './use-unsaved-changes'

/**
 * A `<form>` that posts itself or runs a server action, with the
 * unsaved-changes guard. Submitting hands the edits to the server and the
 * page that follows replaces the form, so the guard stands down then. A form
 * that saves from the client calls `useUnsavedChanges` itself, to stay
 * guarded when the save fails.
 */
export function GuardedForm({
  children,
  onSubmit,
  ...props
}: React.ComponentProps<'form'>) {
  const unsaved = useUnsavedChanges()
  return (
    <form
      {...props}
      {...unsaved.formProps}
      onSubmit={(event) => {
        onSubmit?.(event)
        unsaved.markClean()
      }}
    >
      {unsaved.prompt}
      {children}
    </form>
  )
}
