'use client'

import { useEffect, useState, type ReactNode } from 'react'

/**
 * Mounts its children collapsed, then opens them with a 150 ms height transition. Reduced-motion
 * users get the open state at once. Render it only once the content has been asked for.
 */
export function Expandable({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <div
      className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-150 ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
    >
      <div className="-mx-1 min-h-0 overflow-hidden px-1">{children}</div>
    </div>
  )
}
