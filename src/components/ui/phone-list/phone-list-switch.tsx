'use client'

import type { ReactNode } from 'react'

import { useHydrated } from '../hooks/use-hydrated'
import { useIsMobile } from '../hooks/use-mobile'
import { PhoneRecordListLoading } from './phone-record-list'

/**
 * Chooses a list page's phone rows or its desktop table by breakpoint (D04).
 * Until the client has hydrated, `useIsMobile` cannot be trusted, so both
 * loading states render behind CSS (`md:hidden` and `max-md:hidden`) and the
 * first paint is right at every width. After that only the matching tree is
 * mounted, so only one of them loads data. Each tree sits in a
 * `display: contents` box so the page's flex layout is unchanged.
 */
export function PhoneListSwitch({
  phone,
  desktop,
  desktopFallback = desktop,
}: {
  phone: ReactNode
  desktop: ReactNode
  /** What desktop shows before hydration; defaults to `desktop` itself. */
  desktopFallback?: ReactNode
}) {
  const hydrated = useHydrated()
  const isPhone = useIsMobile()
  return (
    <>
      {!hydrated || isPhone ? (
        <div
          data-slot="phone-list-switch-phone"
          className={hydrated ? 'contents' : 'contents md:hidden'}
        >
          {hydrated ? phone : <PhoneRecordListLoading />}
        </div>
      ) : null}
      {!hydrated || !isPhone ? (
        <div
          data-slot="phone-list-switch-desktop"
          className={hydrated ? 'contents' : 'contents max-md:hidden'}
        >
          {hydrated ? desktop : desktopFallback}
        </div>
      ) : null}
    </>
  )
}
