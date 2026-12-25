'use client'

import * as React from 'react'
import {
  LIST_VIEW_NAME_MAX,
  type ListViewVisibility,
} from '@876/projects/list-views'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/design-system/overlays/alert-dialog'
import { Checkbox } from '@/design-system/forms/checkbox'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import { RadioGroup, RadioGroupItem } from '@/design-system/forms/radio-group'
import { Textarea } from '@/design-system/forms/textarea'

export interface SaveViewFormValues {
  name: string
  description: string
  visibility: ListViewVisibility
  makeDefault?: boolean
  favourite?: boolean
  pin?: boolean
}

export interface SaveViewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit' | 'rename'
  initialValues?: Partial<SaveViewFormValues>
  sharingOnly?: boolean
  pending?: boolean
  error?: string | null
  onSubmit: (values: SaveViewFormValues) => Promise<void> | void
}

/**
 * Dialog for saving a new view, editing a saved view's metadata & sharing, or
 * renaming a saved view.
 */
export function SaveViewDialog({
  open,
  onOpenChange,
  mode,
  initialValues,
  sharingOnly = false,
  pending = false,
  error = null,
  onSubmit,
}: SaveViewDialogProps) {
  const [makeDefault, setMakeDefault] = React.useState(false)
  const [favourite, setFavourite] = React.useState(false)
  const [pin, setPin] = React.useState(false)
  const [name, setName] = React.useState(initialValues?.name ?? '')
  const [description, setDescription] = React.useState(
    initialValues?.description ?? ''
  )
  const [visibility, setVisibility] = React.useState<ListViewVisibility>(
    initialValues?.visibility ?? 'private'
  )
  const [validationError, setValidationError] = React.useState<string | null>(
    null
  )

  const syncKey = [
    open,
    initialValues?.name,
    initialValues?.description,
    initialValues?.visibility,
  ] as const
  const [syncedKey, setSyncedKey] = React.useState(syncKey)
  if (syncedKey.some((value, index) => value !== syncKey[index])) {
    setSyncedKey(syncKey)
    if (open) {
      setName(initialValues?.name ?? '')
      setDescription(initialValues?.description ?? '')
      setVisibility(initialValues?.visibility ?? 'private')
      setMakeDefault(false)
      setFavourite(false)
      setPin(false)
      setValidationError(null)
    }
  }

  const showFullFields = mode !== 'rename'

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setValidationError('Enter a name for this view.')
      return
    }
    if (trimmedName.length > LIST_VIEW_NAME_MAX) {
      setValidationError('View name must be 80 characters or fewer.')
      return
    }
    setValidationError(null)
    await onSubmit({
      name: trimmedName,
      description: description.trim(),
      visibility,
      ...(mode === 'create' && makeDefault ? { makeDefault } : {}),
      ...(mode === 'create' && favourite ? { favourite } : {}),
      ...(mode === 'create' && pin ? { pin } : {}),
    })
  }

  const title =
    mode === 'create'
      ? 'Save view'
      : mode === 'rename'
        ? 'Rename view'
        : 'Edit view details'
  const formId = React.useId()
  const submitLabel =
    mode === 'create'
      ? pending
        ? 'Saving…'
        : 'Save view'
      : pending
        ? 'Saving…'
        : 'Save changes'

  return (
    <Overlay
      id={mode === 'rename' ? 'views.rename' : 'views.save'}
      // Renaming is one field; saving and editing carry sharing options.
      intent={mode === 'rename' ? 'quick-edit' : 'form'}
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={
        sharingOnly
          ? 'Choose who can see this view and how to access it.'
          : 'Configure the name, description, and visibility for this view.'
      }
      size="md"
      submit={{ label: submitLabel, form: formId, pending }}
    >
      <form
        id={formId}
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4"
      >
        <div className="space-y-4">
          {!sharingOnly ? (
            <div>
              <Label htmlFor="save-view-name">Name</Label>
              <Input
                id="save-view-name"
                value={name}
                maxLength={LIST_VIEW_NAME_MAX}
                required
                placeholder="e.g. Overdue work in review"
                onChange={(event) => {
                  setName(event.target.value)
                  if (validationError) setValidationError(null)
                }}
              />
            </div>
          ) : null}

          {showFullFields ? (
            <>
              {!sharingOnly ? (
                <div>
                  <Label htmlFor="save-view-description">Description</Label>
                  <Textarea
                    id="save-view-description"
                    value={description}
                    maxLength={280}
                    rows={2}
                    placeholder="Optional short description"
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </div>
              ) : null}

              <div>
                <Label className="mb-2 block">Visibility</Label>
                <RadioGroup
                  value={visibility}
                  onValueChange={(next) => {
                    setVisibility(next as ListViewVisibility)
                    if (validationError) setValidationError(null)
                  }}
                  aria-label="View visibility"
                  className="gap-2.5"
                >
                  <label
                    htmlFor="visibility-private"
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <RadioGroupItem value="private" id="visibility-private" />
                    <span>Only me</span>
                  </label>
                  <label
                    htmlFor="visibility-organization"
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <RadioGroupItem
                      value="organization"
                      id="visibility-organization"
                    />
                    <span>Everyone in the organization</span>
                  </label>
                </RadioGroup>
              </div>
            </>
          ) : null}

          {mode === 'create' ? (
            <fieldset
              disabled={pending}
              className="flex flex-wrap gap-x-4 gap-y-2"
            >
              <legend className="mb-2 text-sm font-medium">
                Personal preferences
              </legend>
              {(
                [
                  ['Set as my default view', makeDefault, setMakeDefault],
                  ['Favourite', favourite, setFavourite],
                  ['Pin', pin, setPin],
                ] as const
              ).map(([label, checked, setChecked]) => (
                <label key={label} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(next) => setChecked(next === true)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          ) : null}
          {validationError || error ? (
            <p role="alert" className="text-pink-fg text-xs">
              {validationError ?? error}
            </p>
          ) : null}
        </div>
      </form>
    </Overlay>
  )
}

export interface DeleteViewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  viewName: string
  pending?: boolean
  onConfirm: () => Promise<void> | void
}

export function DeleteViewDialog({
  open,
  onOpenChange,
  viewName,
  pending = false,
  onConfirm,
}: DeleteViewDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this view?</AlertDialogTitle>
          <AlertDialogDescription>
            “{viewName}” will be removed for you and anyone it is shared with.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={() => void onConfirm()}
          >
            {pending ? 'Deleting…' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
