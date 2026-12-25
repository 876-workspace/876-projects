'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent } from 'react'
import type {
  Label as LabelRecord,
  UpdateLabelInput,
} from '@876/projects/contracts'

import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/design-system/overlays/alert-dialog'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import { labelsClient } from '@/lib/client'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function LabelEditor({
  label,
  groups,
}: {
  label: LabelRecord
  groups: readonly LabelRecord[] | null
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const href = `/labels/${encodeURIComponent(label.id)}`

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const text = (key: string) => String(form.get(key) ?? '').trim()
    const patch: UpdateLabelInput = {}
    const name = text('name')
    const color = text('color')
    const description = text('description')
    const parentId = text('parentId') || null
    if (name !== label.name) patch.name = name
    if (color !== label.color) {
      if (!/^#[0-9a-f]{6}$/i.test(color)) {
        setMessage('Use a six-digit hex color, such as #6b7280.')
        return
      }
      patch.color = color
    }
    if (description !== (label.description ?? ''))
      patch.description = description || null
    if (!label.isGroup && groups && parentId !== (label.parentId ?? null))
      patch.parentId = parentId
    if (!Object.keys(patch).length) {
      setMessage('Make a change before saving.')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const result = await labelsClient.update(label.id, patch)
      if (result.error) {
        setMessage(result.error.message)
        return
      }
      unsaved.markClean()
      router.replace(href)
      router.refresh()
    } catch {
      setMessage('Could not reach 876 Projects. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {label.isGroup ? 'Label group details' : 'Label details'}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          {...unsaved.formProps}
          className="space-y-4"
          onSubmit={(event) => void save(event)}
        >
          {unsaved.prompt}
          <div className="space-y-2">
            <Label htmlFor={`${id}-name`}>Name</Label>
            <Input
              id={`${id}-name`}
              name="name"
              defaultValue={label.name}
              required
              maxLength={60}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-color`}>Color</Label>
            <Input
              id={`${id}-color`}
              name="color"
              defaultValue={label.color}
              placeholder="#6b7280"
              aria-describedby={`${id}-color-help`}
            />
            <p id={`${id}-color-help`} className="text-fg-muted text-caption">
              Use a six-digit hex color, such as #6b7280, when changing the
              color.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-description`}>Description</Label>
            <Textarea
              id={`${id}-description`}
              name="description"
              defaultValue={label.description ?? ''}
              maxLength={500}
            />
          </div>
          {!label.isGroup &&
            (groups ? (
              <div className="space-y-2">
                <Label htmlFor={`${id}-group`}>Group</Label>
                <NativeSelect
                  id={`${id}-group`}
                  name="parentId"
                  defaultValue={label.parentId ?? ''}
                >
                  <option value="">No group</option>
                  {label.parentId &&
                  !groups.some((group) => group.id === label.parentId) ? (
                    <option value={label.parentId}>
                      Current group (unavailable)
                    </option>
                  ) : null}
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            ) : (
              <Callout tone="warning">
                Group choices could not be loaded. You can still edit the other
                fields.
              </Callout>
            ))}
          {message ? (
            <Callout tone="negative" role="alert">
              {message}
            </Callout>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" loading={busy}>
              Save label
            </Button>
            <Link
              href={href}
              className={buttonVariants({ variant: 'secondary' })}
            >
              Cancel
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

export function DeleteLabel({ label }: { label: LabelRecord }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const target = label.isGroup ? 'label group' : 'label'

  async function remove() {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await labelsClient.delete(label.id)
      if (result.error) {
        setMessage(result.error.message)
        return
      }
      setOpen(false)
      router.replace('/labels')
      router.refresh()
    } catch {
      setMessage('Could not reach 876 Projects. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return
        setMessage(null)
        setOpen(next)
      }}
    >
      <AlertDialogTrigger
        render={<Button type="button" variant="destructive" />}
      >
        Delete {target}
      </AlertDialogTrigger>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {label.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {label.isGroup
              ? 'This permanently deletes the group. Its labels will remain without a group.'
              : 'This permanently deletes the label and removes it from items using it.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {message ? (
          <Callout tone="negative" role="alert">
            {message}
          </Callout>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant="destructive"
            loading={busy}
            onClick={() => void remove()}
          >
            {`Delete ${target}`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
