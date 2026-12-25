'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'

import { Callout } from '@/design-system/data/callout'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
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
    onClose()
    router.refresh()
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        <form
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
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={destructive ? 'destructive' : 'default'}
              disabled={pending}
            >
              {submitLabel}
            </Button>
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
