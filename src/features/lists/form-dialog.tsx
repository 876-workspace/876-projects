'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'

import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'
import { Callout } from '@/design-system/data/callout'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

export type FormResult = { ok: true } | { ok: false; message: string }

/** A short form over a list. What failed stays with what was typed. */
export function FormDialog({
  title,
  description,
  submitLabel,
  destructive = false,
  onSubmit,
  onClose,
  children,
}: {
  title: string
  description?: ReactNode
  submitLabel: string
  destructive?: boolean
  onSubmit: (form: FormData) => Promise<FormResult>
  onClose: () => void
  children?: ReactNode
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const unsaved = useUnsavedChanges()
  const close = () => unsaved.requestLeave(onClose)

  async function submit(form: FormData) {
    setPending(true)
    setError(null)
    const result = await onSubmit(form).catch((): FormResult => ({
      ok: false,
      message: 'The change could not be saved. Try again.',
    }))
    setPending(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    unsaved.markClean()
    onClose()
    router.refresh()
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        {unsaved.prompt}
        <form
          {...unsaved.formProps}
          className="flex flex-col gap-4"
          // Not `action`, which would empty the fields after a failure.
          onSubmit={(event) => {
            event.preventDefault()
            if (!pending) void submit(new FormData(event.currentTarget))
          }}
        >
          {error ? (
            <Callout tone="negative" role="alert" label="Not saved">
              {error}
            </Callout>
          ) : null}
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <ActionButton
              type="submit"
              variant={destructive ? 'destructive' : 'default'}
              busy={pending}
            >
              {submitLabel}
            </ActionButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** What a request for a change came to, as a form reads it. */
export const formResult = ({
  error,
}: {
  error: { message: string } | null
}): FormResult => (error ? { ok: false, message: error.message } : { ok: true })

/** A field's text, or undefined when it is empty. */
export function formText(form: FormData, name: string): string | undefined {
  const value = form.get(name)
  return (typeof value === 'string' && value.trim()) || undefined
}
