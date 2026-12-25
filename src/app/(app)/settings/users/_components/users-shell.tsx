'use client'

import type { ReactNode } from 'react'
import { useParams } from 'next/navigation'

/**
 * The list alone, or, with a member open, the other people beside the member.
 */
export function UsersShell({
  rail,
  children,
}: {
  rail: ReactNode
  children: ReactNode
}) {
  const params = useParams()
  const open =
    typeof params?.membershipId === 'string' && params.membershipId !== ''
  if (!open) return <div className="min-w-0">{children}</div>
  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="hidden min-w-0 lg:block">{rail}</div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
