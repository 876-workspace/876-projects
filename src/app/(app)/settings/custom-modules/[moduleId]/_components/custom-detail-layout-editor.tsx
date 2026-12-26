'use client'

import { useMemo, useState, type FormEvent } from 'react'
import {
  updateCustomRecordDetailLayoutSchema,
  type CustomModule,
  type CustomModuleField,
  type CustomRecordDetailLayout,
} from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { RecordDetailLayout } from '@/features/projects/components/record-detail-layout'
import { request } from '@/lib/client/request'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const blank: CustomRecordDetailLayout = { pinned: [], hidden: [], groups: [] }
type Group = CustomRecordDetailLayout['groups'][number]

function arrayMove<T>(items: T[], index: number, offset: number) {
  if (index < 0 || index + offset < 0 || index + offset >= items.length)
    return items
  const result = [...items]
  const first = result[index]!
  result[index] = result[index + offset]!
  result[index + offset] = first
  return result
}

function sanitize(
  layout: CustomRecordDetailLayout,
  fields: readonly CustomModuleField[]
) {
  const known = new Set(fields.map((field) => field.key))
  const filter = (keys: string[]) => keys.filter((key) => known.has(key))
  return {
    pinned: filter(layout.pinned),
    hidden: filter(layout.hidden),
    groups: layout.groups.map((group) => ({
      ...group,
      propertyKeys: filter(group.propertyKeys),
    })),
  }
}

export function CustomDetailLayoutEditor({
  module,
  fields,
}: {
  module: CustomModule
  fields: readonly CustomModuleField[]
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [draft, setDraft] = useState(module.detailLayout ?? blank)
  const [version, setVersion] = useState(module.version)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const display = useMemo(() => sanitize(draft, fields), [draft, fields])
  const items = fields.map(({ key, label, fieldType }) => ({
    fieldKey: key,
    label,
    fieldType,
  }))
  function placement(key: string, layout: CustomRecordDetailLayout) {
    if (layout.pinned.includes(key)) return 'pinned'
    if (layout.hidden.includes(key)) return 'hidden'
    return (
      layout.groups.find((group) => group.propertyKeys.includes(key))?.id ??
      'default'
    )
  }
  function place(key: string, target: string) {
    setDraft((current) => {
      if (
        target === 'pinned' &&
        !current.pinned.includes(key) &&
        current.pinned.length >= 8
      )
        return current
      const pinned = current.pinned.filter((item) => item !== key)
      const hidden = current.hidden.filter((item) => item !== key)
      if (target === 'pinned') pinned.push(key)
      if (target === 'hidden') hidden.push(key)
      return {
        pinned,
        hidden,
        groups: current.groups.map((group) => {
          const propertyKeys = group.propertyKeys.filter((item) => item !== key)
          if (target === group.id) propertyKeys.push(key)
          return { ...group, propertyKeys }
        }),
      }
    })
  }
  function groupChange(index: number, props: Partial<Group>) {
    setDraft((current) => ({
      ...current,
      groups: current.groups.map((group, i) =>
        i === index ? { ...group, ...props } : group
      ),
    }))
  }
  function moveProperty(key: string, offset: number) {
    setDraft((current) => {
      if (current.pinned.includes(key))
        return {
          ...current,
          pinned: arrayMove(
            current.pinned,
            current.pinned.indexOf(key),
            offset
          ),
        }
      return {
        ...current,
        groups: current.groups.map((group) => ({
          ...group,
          propertyKeys: arrayMove(
            group.propertyKeys,
            group.propertyKeys.indexOf(key),
            offset
          ),
        })),
      }
    })
  }
  async function persist(reset = false) {
    if (busy) return
    setMessage('')
    setError('')
    const body = updateCustomRecordDetailLayoutSchema.safeParse({
      expectedVersion: version,
      detailLayout: reset ? null : display,
    })
    if (!body.success) {
      setError('Enter valid group names and property placements before saving.')
      return
    }
    setBusy(true)
    try {
      const result = await request<CustomModule>(
        `/api/custom-modules/${encodeURIComponent(module.id)}/detail-layout`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body.data),
        }
      )
      if (result.error || !result.data) {
        setError(
          result.error?.message ?? 'The detail layout could not be saved.'
        )
        return
      }
      setVersion(result.data.version)
      setDraft(result.data.detailLayout ?? blank)
      setMessage(
        reset
          ? 'Default detail layout restored.'
          : 'Record detail layout saved.'
      )
      unsaved.markClean()
      router.refresh()
    } catch {
      setError('The detail layout could not be saved.')
    } finally {
      setBusy(false)
    }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void persist()
  }
  return (
    <form
      {...unsaved.formProps}
      onSubmit={save}
      aria-label="Record detail layout designer"
      className="space-y-5"
    >
      {unsaved.prompt}
      <p className="text-fg-muted text-caption">
        Arrange properties on record pages. This does not change forms,
        validation, or access to the underlying data.
      </p>
      <fieldset className="space-y-3">
        <legend className="font-medium">Property groups</legend>
        {display.groups.map((group, index) => (
          <div
            className="border-line rounded-control flex flex-wrap items-end gap-2 border p-3"
            key={group.id}
          >
            <FormRow
              label={`Group ${index + 1} name`}
              htmlFor={`group-name-${group.id}`}
            >
              <Input
                id={`group-name-${group.id}`}
                required
                maxLength={80}
                value={group.title}
                onChange={(e) => groupChange(index, { title: e.target.value })}
              />
            </FormRow>
            <FormRow label="Area" htmlFor={`group-area-${group.id}`}>
              <NativeSelect
                id={`group-area-${group.id}`}
                value={group.area}
                onChange={(e) =>
                  groupChange(index, {
                    area: e.target.value === 'sidebar' ? 'sidebar' : 'main',
                  })
                }
              >
                <option value="main">Main content</option>
                <option value="sidebar">Detail panel</option>
              </NativeSelect>
            </FormRow>
            <Button
              type="button"
              variant="outline"
              disabled={index === 0}
              aria-label={`Move group ${index + 1} up`}
              onClick={() =>
                setDraft({
                  ...draft,
                  groups: arrayMove(draft.groups, index, -1),
                })
              }
            >
              Up
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={index === display.groups.length - 1}
              aria-label={`Move group ${index + 1} down`}
              onClick={() =>
                setDraft({
                  ...draft,
                  groups: arrayMove(draft.groups, index, 1),
                })
              }
            >
              Down
            </Button>
            <Button
              type="button"
              variant="outline"
              aria-label={`Remove group ${index + 1}`}
              onClick={() =>
                setDraft({
                  ...draft,
                  groups: draft.groups.filter((value) => value.id !== group.id),
                })
              }
            >
              Remove
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          disabled={display.groups.length >= 12}
          onClick={() =>
            setDraft({
              ...draft,
              groups: [
                ...draft.groups,
                {
                  id: crypto.randomUUID(),
                  title: 'New group',
                  area: 'main',
                  propertyKeys: [],
                },
              ],
            })
          }
        >
          Add property group
        </Button>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="font-medium">Property placement</legend>
        {fields.map((field) => {
          const target = placement(field.key, display)
          const ordered =
            target === 'pinned'
              ? display.pinned
              : (display.groups.find(({ id }) => id === target)?.propertyKeys ??
                [])
          const index = ordered.indexOf(field.key)
          return (
            <div key={field.id} className="flex flex-wrap items-end gap-2">
              <FormRow label={field.label} htmlFor={`placement-${field.id}`}>
                <NativeSelect
                  id={`placement-${field.id}`}
                  value={target}
                  onChange={(e) => place(field.key, e.target.value)}
                >
                  <option value="default">Other properties</option>
                  <option
                    value="pinned"
                    disabled={target !== 'pinned' && display.pinned.length >= 8}
                  >
                    Pinned at top
                  </option>
                  <option value="hidden">Hide from detail</option>
                  {display.groups.map((group) => (
                    <option value={group.id} key={group.id}>
                      {group.title || 'Untitled group'}
                    </option>
                  ))}
                </NativeSelect>
              </FormRow>
              {index >= 0 && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={index === 0}
                    aria-label={`Move ${field.label} up`}
                    onClick={() => moveProperty(field.key, -1)}
                  >
                    Up
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={index === ordered.length - 1}
                    aria-label={`Move ${field.label} down`}
                    onClick={() => moveProperty(field.key, 1)}
                  >
                    Down
                  </Button>
                </>
              )}
            </div>
          )
        })}
      </fieldset>
      <section className="space-y-3" aria-label="Record detail preview">
        <h3 className="font-semibold">Preview</h3>
        <RecordDetailLayout definition={display} fields={items} values={{}} />
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={busy}>
          Save detail layout
        </Button>
        <ActionButton
          type="button"
          variant="outline"
          busy={busy}
          onClick={() => void persist(true)}
        >
          Restore default
        </ActionButton>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </form>
  )
}
