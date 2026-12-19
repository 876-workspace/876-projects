'use client'

import * as React from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Dialog } from '@base-ui/react/dialog'

import { useIsCompact } from '../../environment/use-size-class'
import {
  OverlayBody,
  OverlayFooter,
  OverlaySubmitButton,
} from '../overlay-parts'
import { useKeyboardInset } from '../use-keyboard-inset'
import type { PresentationProps } from '../types'
import { finalFocusTo } from './shared'

/**
 * Centred dialog (confirm, quick-edit, and forms from medium up). On a phone
 * it stays centred in the space above the software keyboard (O3). A confirm
 * is an alert dialog: it does not close on an outside press, and it shows its
 * description; other dialogs keep the description for screen readers.
 */
export function DialogPresentation({
  id,
  intent,
  open,
  close,
  title,
  description,
  size = 'sm',
  submit,
  cancelLabel = 'Cancel',
  loading,
  returnFocus,
  interceptLinks,
  children,
}: PresentationProps) {
  const compact = useIsCompact()
  useKeyboardInset(open && compact)
  const Primitive = intent === 'confirm' ? AlertDialog : Dialog
  return (
    <Primitive.Root open={open} onOpenChange={(next) => !next && close()}>
      <Primitive.Portal>
        <Primitive.Backdrop
          data-slot="overlay-scrim"
          data-console-ds=""
          className="ds-overlay-scrim"
        />
        <Primitive.Popup
          data-slot="overlay-dialog"
          data-console-ds=""
          data-overlay-id={id}
          data-intent={intent}
          data-size={size}
          finalFocus={finalFocusTo(returnFocus)}
          onClickCapture={interceptLinks}
          className="ds-overlay-dialog"
        >
          <div className="ds-overlay-dialog-heading">
            <Primitive.Title className="ds-overlay-dialog-title">
              {title}
            </Primitive.Title>
            {description ? (
              <Primitive.Description
                className={
                  intent === 'confirm'
                    ? 'ds-overlay-dialog-description'
                    : 'sr-only'
                }
              >
                {description}
              </Primitive.Description>
            ) : null}
          </div>
          {children ? (
            <React.Suspense fallback={loading ?? null}>
              <OverlayBody>{children}</OverlayBody>
            </React.Suspense>
          ) : null}
          {submit ? (
            <OverlayFooter>
              <Primitive.Close
                render={
                  <button type="button" className="ds-overlay-text-button" />
                }
                disabled={submit.pending}
              >
                {cancelLabel}
              </Primitive.Close>
              <OverlaySubmitButton submit={submit} />
            </OverlayFooter>
          ) : null}
        </Primitive.Popup>
      </Primitive.Portal>
    </Primitive.Root>
  )
}
