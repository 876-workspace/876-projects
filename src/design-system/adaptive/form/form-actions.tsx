'use client'

import * as React from 'react'
import { RecordCollectionLink as Link } from '@/components/ui/views/record-collection-navigation'

import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/design-system/primitives/button'

import { useSizeClass } from '../environment/use-size-class'
import { useKeyboardInset } from '../overlay/use-keyboard-inset'
import { setFormFocused } from './form-focus'

/**
 * Moves focus to the first invalid field of `form` (or its error message)
 * and scrolls it into view above the form bar, after a failed save.
 */
export function focusFirstProblem(form: HTMLFormElement | null) {
  if (!form) return
  const field =
    form.querySelector<HTMLElement>('[aria-invalid="true"]') ??
    form.querySelector<HTMLElement>('[data-slot="form-actions-error"]')
  if (!field) return
  if (field.matches('[data-slot="form-actions-error"]'))
    field.setAttribute('tabindex', '-1')
  field.scrollIntoView?.({ block: 'center' })
  field.focus({ preventScroll: true })
}

/**
 * A form's Save and Cancel (Phase 6). On medium and expanded they sit at the
 * end of the form, as forms place them today. On compact they ride in a bar
 * fixed to the bottom of the visual viewport, above the keyboard
 * (`interactive-widget=resizes-content`, with `visualViewport` offsets where
 * the viewport meta is ignored); the dock steps away while the form has
 * focus. Save is the primary button and submits the form; Cancel goes back.
 * Render inside the `<form>`.
 */
export function FormActions({
  cancelHref,
  onCancel,
  submitLabel = 'Save changes',
  pendingLabel = 'Saving…',
  pending = false,
  disabled = false,
  error,
  className,
}: {
  /** Where Cancel goes. The unsaved-changes guard asks first when dirty. */
  cancelHref?: string
  /** Cancel as a handler, when it is not a link. */
  onCancel?: () => void
  submitLabel?: string
  pendingLabel?: string
  pending?: boolean
  disabled?: boolean
  /** The save's error; a new one moves focus to the first invalid field. */
  error?: React.ReactNode
  className?: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const size = useSizeClass()
  const compact = size === 'compact'
  const [focused, setFocused] = React.useState(false)
  useKeyboardInset(compact && focused)

  React.useEffect(() => {
    const form = ref.current?.closest('form')
    if (!form) return
    const update = () => {
      const inside = form.contains(document.activeElement)
      setFocused(inside)
      setFormFocused(inside)
    }
    const onFocusOut = () => window.setTimeout(update, 0)
    form.addEventListener('focusin', update)
    form.addEventListener('focusout', onFocusOut)
    return () => {
      form.removeEventListener('focusin', update)
      form.removeEventListener('focusout', onFocusOut)
      setFormFocused(false)
    }
  }, [])

  React.useEffect(() => {
    if (!error) return
    focusFirstProblem(ref.current?.closest('form') ?? null)
  }, [error])

  const cancel = cancelHref ? (
    <Link
      href={cancelHref}
      data-slot="form-cancel"
      aria-disabled={pending || undefined}
      className={buttonVariants({ variant: 'outline' })}
    >
      Cancel
    </Link>
  ) : onCancel ? (
    <Button
      type="button"
      variant="outline"
      data-slot="form-cancel"
      onClick={onCancel}
      disabled={pending}
    >
      Cancel
    </Button>
  ) : null

  return (
    <>
      <div
        ref={ref}
        data-slot="form-actions"
        className={cn('ds-form-actions', className)}
      >
        {error ? (
          <p
            role="alert"
            data-slot="form-actions-error"
            className="ds-form-actions-error"
          >
            {error}
          </p>
        ) : null}
        <div className="ds-form-actions-buttons">
          {cancel}
          <Button
            type="submit"
            data-slot="form-save"
            disabled={pending || disabled}
            aria-busy={pending || undefined}
          >
            {pending ? pendingLabel : submitLabel}
          </Button>
        </div>
      </div>
      {/* Keeps the end of the form clear of the fixed bar on compact. */}
      <span aria-hidden="true" className="ds-form-spacer" />
    </>
  )
}
