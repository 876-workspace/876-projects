'use client'

import type { ReactNode } from 'react'

import { useResourceViewContext } from '@/design-system/views'

/**
 * A phone row's status badge, left out on the standard view named for that
 * status: every row there has it.
 */
export function UnlessViewSays({
  status,
  children,
}: {
  status: string
  children: ReactNode
}) {
  const { activeViewRef } = useResourceViewContext()
  return activeViewRef === `system:${status}` ? null : children
}
