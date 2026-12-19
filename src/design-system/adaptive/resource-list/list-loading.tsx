'use client'

import type * as React from 'react'
import { PhoneRecordListLoading } from '@/components/ui/phone-list'

import { useSizeClass } from '../environment/use-size-class'

/**
 * A list route's loading state. On compact it is the phone rows' skeleton,
 * chosen from the server's size hint so a phone never paints a table
 * skeleton first; otherwise `desktop`.
 */
export function ResourceListLoading({ desktop }: { desktop: React.ReactNode }) {
  const compact = useSizeClass() === 'compact'
  if (!compact) return desktop
  return (
    <div data-slot="resource-list-loading" className="ds-resource-list-phone">
      <PhoneRecordListLoading />
    </div>
  )
}
