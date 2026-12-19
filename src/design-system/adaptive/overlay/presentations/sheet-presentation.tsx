'use client'

import * as React from 'react'
import { Drawer } from '@base-ui/react/drawer'

import {
  OverlayBody,
  OverlayCloseButton,
  OverlayFooter,
  OverlayHeader,
  OverlayHeaderCapsule,
  OverlaySubmitButton,
} from '../overlay-parts'
import { resolveDetents } from '../presentation'
import type { PresentationProps } from '../types'
import { finalFocusTo } from './shared'

/**
 * Bottom sheet with detents (inspectors on phones and tablets, pickers on
 * phones). Drag from the grabber or header to move between detents; below
 * the lowest one it closes (O5). The body opts out of the drag so it scrolls.
 */
export function SheetPresentation({
  id,
  intent,
  open,
  close,
  title,
  description,
  detents,
  headerActions = [],
  submit,
  cancelLabel = 'Cancel',
  loading,
  returnFocus,
  interceptLinks,
  children,
}: PresentationProps) {
  const snapPoints = resolveDetents(intent, detents)
  const tallest = Math.max(...snapPoints)
  const [snapPoint, setSnapPoint] = React.useState<number | string | null>(
    snapPoints[0] ?? 1
  )
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => !next && close()}
      snapPoints={[...snapPoints]}
      snapPoint={snapPoint}
      onSnapPointChange={setSnapPoint}
    >
      <Drawer.Portal>
        <Drawer.Backdrop
          data-slot="overlay-scrim"
          data-console-ds=""
          className="ds-overlay-scrim"
        />
        <Drawer.Viewport className="ds-overlay-sheet-viewport">
          <Drawer.Popup
            data-slot="overlay-sheet"
            data-console-ds=""
            data-overlay-id={id}
            data-intent={intent}
            data-full={tallest >= 1 || undefined}
            finalFocus={finalFocusTo(returnFocus)}
            onClickCapture={interceptLinks}
            className="ds-overlay-sheet"
            style={
              {
                '--ds-overlay-sheet-max': String(Math.min(tallest, 1)),
              } as React.CSSProperties
            }
          >
            <OverlayHeader
              grabber
              leading={
                <OverlayCloseButton
                  render={(props) => <Drawer.Close {...props} />}
                />
              }
              title={
                <Drawer.Title className="ds-overlay-title">
                  {title}
                </Drawer.Title>
              }
              trailing={<OverlayHeaderCapsule actions={headerActions} />}
            />
            {description ? (
              <Drawer.Description className="sr-only">
                {description}
              </Drawer.Description>
            ) : null}
            <Drawer.Content
              data-base-ui-swipe-ignore=""
              className="ds-overlay-sheet-content"
            >
              <React.Suspense fallback={loading ?? null}>
                <OverlayBody>{children}</OverlayBody>
              </React.Suspense>
            </Drawer.Content>
            {submit ? (
              <OverlayFooter>
                <Drawer.Close
                  render={
                    <button type="button" className="ds-overlay-text-button" />
                  }
                >
                  {cancelLabel}
                </Drawer.Close>
                <OverlaySubmitButton submit={submit} />
              </OverlayFooter>
            ) : null}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
