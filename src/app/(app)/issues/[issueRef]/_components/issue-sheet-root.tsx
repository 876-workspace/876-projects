'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import { Sheet } from '@/design-system/overlays/sheet'

import { ISSUE_DETAILS_COMMAND } from '../_lib/issue-actions'

export function IssueSheetRoot({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  useActionCommands({ [ISSUE_DETAILS_COMMAND]: () => setOpen(true) })

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 901px)')
    const closeOnDesktop = (event: MediaQueryListEvent | MediaQueryList) => {
      if (event.matches) setOpen(false)
    }
    closeOnDesktop(desktop)
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!window.matchMedia('(min-width: 901px)').matches) setOpen(nextOpen)
      }}
    >
      {children}
    </Sheet>
  )
}
