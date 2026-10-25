'use client'

import { useEffect, useState, type ReactNode } from 'react'

import { ProjectsSheet } from '@/design-system/overlays/projects-sheet'

export function IssueSheetRoot({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)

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
    <ProjectsSheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!window.matchMedia('(min-width: 901px)').matches) setOpen(nextOpen)
      }}
    >
      {children}
    </ProjectsSheet>
  )
}
