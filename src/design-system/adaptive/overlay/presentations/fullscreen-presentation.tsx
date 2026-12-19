'use client'

import * as React from 'react'
import { Dialog } from '@base-ui/react/dialog'

import {
  OverlayBody,
  OverlayHeader,
  OverlaySubmitButton,
} from '../overlay-parts'
import { useKeyboardInset } from '../use-keyboard-inset'
import type { PresentationProps } from '../types'
import { finalFocusTo } from './shared'

/**
 * A form on a phone: the whole screen, Cancel at the left of the header, the
 * title centred and the main button at the right.
 */
export function FullscreenPresentation({
  id,
  intent,
  open,
  close,
  title,
  description,
  submit,
  cancelLabel = 'Cancel',
  loading,
  returnFocus,
  interceptLinks,
  children,
}: PresentationProps) {
  useKeyboardInset(open)
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && close()}>
      <Dialog.Portal>
        <Dialog.Popup
          data-slot="overlay-fullscreen"
          data-console-ds=""
          data-overlay-id={id}
          data-intent={intent}
          finalFocus={finalFocusTo(returnFocus)}
          onClickCapture={interceptLinks}
          className="ds-overlay-fullscreen"
        >
          <OverlayHeader
            leading={
              <Dialog.Close
                render={
                  <button type="button" className="ds-overlay-text-button" />
                }
              >
                {cancelLabel}
              </Dialog.Close>
            }
            title={
              <Dialog.Title className="ds-overlay-title">{title}</Dialog.Title>
            }
            trailing={
              submit ? (
                <OverlaySubmitButton
                  submit={submit}
                  className="ds-overlay-header-submit"
                />
              ) : null
            }
          />
          {description ? (
            <Dialog.Description className="sr-only">
              {description}
            </Dialog.Description>
          ) : null}
          <React.Suspense fallback={loading ?? null}>
            <OverlayBody>{children}</OverlayBody>
          </React.Suspense>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
