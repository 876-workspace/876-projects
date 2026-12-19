'use client'

import * as React from 'react'
import { Menu } from '@base-ui/react/menu'
import { Popover } from '@base-ui/react/popover'

import { OverlayBody } from '../overlay-parts'
import type { PresentationProps } from '../types'
import { finalFocusTo } from './shared'

/**
 * Anchored popover. A `menu` is a Base UI Menu (role="menu", arrow keys,
 * typeahead) that grows out of its anchor's corner; a `picker` is a Popover
 * with a title.
 */
export function PopoverPresentation({
  id,
  intent,
  open,
  close,
  title,
  description,
  anchor,
  loading,
  returnFocus,
  interceptLinks,
  children,
}: PresentationProps) {
  if (intent === 'menu') {
    return (
      <Menu.Root open={open} onOpenChange={(next) => !next && close()}>
        <Menu.Portal>
          <Menu.Positioner
            anchor={anchor}
            side="bottom"
            align="end"
            sideOffset={8}
            className="ds-overlay-positioner"
          >
            <Menu.Popup
              aria-label={title}
              data-slot="overlay-menu"
              data-console-ds=""
              data-overlay-id={id}
              finalFocus={finalFocusTo(returnFocus)}
              onClickCapture={interceptLinks}
              className="ds-overlay-menu"
            >
              {children}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    )
  }
  return (
    <Popover.Root open={open} onOpenChange={(next) => !next && close()}>
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          side="bottom"
          align="start"
          sideOffset={8}
          className="ds-overlay-positioner"
        >
          <Popover.Popup
            data-slot="overlay-popover"
            data-console-ds=""
            data-overlay-id={id}
            data-intent={intent}
            finalFocus={finalFocusTo(returnFocus)}
            onClickCapture={interceptLinks}
            className="ds-overlay-popover"
          >
            <Popover.Title className="ds-overlay-popover-title">
              {title}
            </Popover.Title>
            {description ? (
              <Popover.Description className="sr-only">
                {description}
              </Popover.Description>
            ) : null}
            <React.Suspense fallback={loading ?? null}>
              <OverlayBody>{children}</OverlayBody>
            </React.Suspense>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
