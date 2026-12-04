'use client'

import { useState } from 'react'

import { Input } from '@/design-system/forms/input'
import { RadioGroup, RadioGroupItem } from '@/design-system/forms/radio-group'
import { Textarea } from '@/design-system/forms/textarea'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { Button } from '@/design-system/primitives/button'

export type SaveReportValues = {
  name: string
  description: string | null
  visibility: 'personal' | 'shared'
}

export function SaveReportDialog({
  title,
  initial,
  canShare,
  onClose,
  onSubmit,
}: {
  title: string
  initial?: SaveReportValues
  canShare: boolean
  onClose: () => void
  /** Resolves to the message to show, or `null` when saved. */
  onSubmit: (values: SaveReportValues) => Promise<string | null>
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [visibility, setVisibility] = useState(
    initial?.visibility ?? 'personal'
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return setError('Give this report a name.')
    setBusy(true)
    setError(null)
    const failure = await onSubmit({
      name: name.trim(),
      description: description.trim() || null,
      visibility,
    })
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
          <label className="text-fg text-small flex flex-col gap-1.5 font-medium">
            Description
            <Textarea
              value={description}
              maxLength={1000}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-fg text-small mb-2 font-medium">
              Who can open it
            </legend>
            <RadioGroup
              value={visibility}
              onValueChange={(value) =>
                setVisibility(value as SaveReportValues['visibility'])
              }
            >
              <label className="text-fg text-small flex items-center gap-2">
                <RadioGroupItem value="personal" />
                Personal
              </label>
              {canShare || initial?.visibility === 'shared' ? (
                <label className="text-fg text-small flex items-center gap-2">
                  <RadioGroupItem value="shared" />
                  Shared with everyone who can run this report
                </label>
              ) : null}
            </RadioGroup>
          </fieldset>
          {error ? (
            <p role="alert" className="text-bad text-small">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save report
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
