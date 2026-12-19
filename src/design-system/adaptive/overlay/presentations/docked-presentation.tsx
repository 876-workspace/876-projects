'use client'

import * as React from 'react'
import { createPortal } from 'react-dom'
import { XIcon } from '@/components/ui/icons'

import { useDockHost } from '../../shell/dock-host'

import { cn } from '@/lib/utils'
import type { PresentationProps } from '../types'

/**
 * An inspector beside or above the content on wide screens: in the page flow,
 * no focus trap, no scroll lock. Inside the shell's DockHost it renders in
 * the right-hand column (the newest panel wins); elsewhere it renders where
 * the `<Overlay>` stands. Escape inside it closes it.
 */
export function DockedPresentation({
  id,
  intent,
  open,
  close,
  title,
  description,
  dockedClassName,
  dockedHeader = true,
  dockedWidth = 'md',
  dockedPlacement = 'host',
  loading,
  children,
}: PresentationProps) {
  const headingId = React.useId()
  const dockHost = useDockHost()
  const host = dockedPlacement === 'host' ? dockHost : null
  const register = host?.register
  const hosted = Boolean(host?.container)
  React.useEffect(() => {
    if (!open || !hosted || !register) return
    return register()
  }, [open, hosted, register])
  if (!open) return null
  const panel = (
    <section
      aria-label={dockedHeader ? undefined : title}
      aria-labelledby={dockedHeader ? headingId : undefined}
      data-slot="overlay-docked"
      data-console-ds=""
      data-overlay-id={id}
      data-intent={intent}
      data-width={dockedWidth}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.stopPropagation()
          close()
        }
      }}
      className={cn('ds-overlay-docked', dockedClassName)}
    >
      {dockedHeader ? (
        <header className="ds-overlay-docked-header">
          <h2 id={headingId} className="ds-overlay-title">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="ds-overlay-close"
          >
            <XIcon aria-hidden="true" />
          </button>
        </header>
      ) : null}
      {description && dockedHeader ? (
        <p className="sr-only">{description}</p>
      ) : null}
      <React.Suspense fallback={loading ?? null}>{children}</React.Suspense>
    </section>
  )
  return host?.container ? createPortal(panel, host.container) : panel
}
