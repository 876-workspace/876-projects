'use client'

import { useState } from 'react'

import { Input } from '@/design-system/forms/input'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

export function DashboardNameDialog({
  title,
  submitLabel,
  initial = '',
  onClose,
  onSubmit,
}: {
  title: string
  submitLabel: string
  initial?: string
  onClose: () => void
  /** Resolves to the message to show, or `null` when saved. */
  onSubmit: (name: string) => Promise<string | null>
}) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return setError('Give this dashboard a name.')
    setBusy(true)
    setError(null)
    const failure = await onSubmit(name.trim())
    setBusy(false)
    if (failure) setError(failure)
    else onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <label className="text-fg text-small flex flex-col gap-1.5 font-medium">
            Name
            <Input
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {error ? (
            <p role="alert" className="text-bad text-small">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <ActionButton type="submit" busy={busy}>
              {submitLabel}
            </ActionButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
