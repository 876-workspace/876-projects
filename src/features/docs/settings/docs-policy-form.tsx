'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import type {
  DocsEffectivePolicy,
  DocsPolicyFloor,
  DocsPolicyRecord,
} from '@876/projects/contracts'
import {
  DEPTH_LABELS,
  ENFORCEMENT_LABELS,
  PROFILE_LABELS,
  SCOPE_LABELS,
  SOURCE_LABELS,
  VISIBILITY_LABELS,
  enforcementOptions,
  scopeOptions,
} from './docs-policy-options'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const INHERIT = ''

type Props = {
  /** Where the form saves: the organization default or one project. */
  endpoint: string
  record: DocsPolicyRecord
  /** The policy in force, for showing inherited values and their source. */
  effective: DocsEffectivePolicy | null
  /** The organization floor a project may not go below; null on the organization page. */
  floor: DocsPolicyFloor | null
  canEdit: boolean
  scopeLabel: 'organization' | 'project'
}

const fieldClass = 'rounded-control border-line bg-raised border px-3 py-2'

function Field({
  label,
  name,
  value,
  options,
  inherited,
  disabled,
}: {
  label: string
  name: string
  value: string | null | undefined
  options: ReadonlyArray<readonly [string, string]>
  inherited: string | null
  disabled: boolean
}) {
  return (
    <label className="text-caption grid gap-1">
      {label}
      <select
        name={name}
        defaultValue={value ?? INHERIT}
        disabled={disabled}
        className={fieldClass}
      >
        <option value={INHERIT}>{inherited ?? 'Use the default'}</option>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  )
}

function inheritedLabel(
  effective: DocsEffectivePolicy | null,
  field: keyof DocsEffectivePolicy['sources'],
  display: string
) {
  if (!effective) return null
  const source = effective.sources[field]
  return source === 'project'
    ? null
    : `${SOURCE_LABELS[source ?? 'built-in']}: ${display}`
}

function readChoice(form: FormData, name: string): string | null {
  const value = String(form.get(name) ?? '')
  return value === INHERIT ? null : value
}

function readBoolean(form: FormData, name: string): boolean | null {
  const value = readChoice(form, name)
  return value === null ? null : value === 'on'
}

export function DocsPolicyForm({
  endpoint,
  record,
  effective,
  floor,
  canEdit,
  scopeLabel,
}: Props) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const settings = record.settings

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSaved(false)
    const form = new FormData(event.currentTarget)
    const review = readBoolean(form, 'requireReview')
    const publish = readBoolean(form, 'agentPublish')
    const body: Record<string, unknown> = {
      enforcement: readChoice(form, 'enforcement'),
      scope: readChoice(form, 'scope'),
      profile: readChoice(form, 'profile'),
      depth: readChoice(form, 'depth'),
      defaultVisibility: readChoice(form, 'defaultVisibility'),
      publishing: review === null ? null : { requireReview: review },
      agentRights: publish === null ? null : { draft: true, publish },
    }
    if (scopeLabel === 'organization') {
      const floorEnforcement = readChoice(form, 'floorEnforcement')
      body.floor = floorEnforcement
        ? {
            enforcement: floorEnforcement,
            scope: readChoice(form, 'floorScope') ?? 'contracts',
            allowDisabled: form.get('allowDisabled') === 'on',
          }
        : null
    }
    const response = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = await response.json().catch(() => null)
    setBusy(false)
    if (!response.ok) {
      setError(
        payload?.error ?? 'The documentation settings could not be saved.'
      )
      return
    }
    setSaved(true)
    unsaved.markClean()
    router.refresh()
  }

  const enforcement = enforcementOptions(floor).map(
    (value) => [value, ENFORCEMENT_LABELS[value]] as const
  )
  const scopes = scopeOptions(floor).map(
    (value) => [value, SCOPE_LABELS[value]] as const
  )
  const disabled = !canEdit || busy

  return (
    <form
      {...unsaved.formProps}
      onSubmit={submit}
      className="rounded-control border-line bg-raised grid gap-4 border p-4"
    >
      {unsaved.prompt}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Enforcement"
          name="enforcement"
          value={settings.enforcement}
          options={enforcement}
          inherited={inheritedLabel(
            effective,
            'enforcement',
            effective ? ENFORCEMENT_LABELS[effective.enforcement] : ''
          )}
          disabled={disabled}
        />
        <Field
          label="What must be documented"
          name="scope"
          value={settings.scope}
          options={scopes}
          inherited={inheritedLabel(
            effective,
            'scope',
            effective ? SCOPE_LABELS[effective.scope] : ''
          )}
          disabled={disabled}
        />
        <Field
          label="Profile"
          name="profile"
          value={settings.profile}
          options={Object.entries(PROFILE_LABELS)}
          inherited={inheritedLabel(
            effective,
            'profile',
            effective ? PROFILE_LABELS[effective.profile] : ''
          )}
          disabled={disabled}
        />
        <Field
          label="Depth"
          name="depth"
          value={settings.depth}
          options={Object.entries(DEPTH_LABELS)}
          inherited={inheritedLabel(
            effective,
            'depth',
            effective ? DEPTH_LABELS[effective.depth] : ''
          )}
          disabled={disabled}
        />
        <Field
          label="Review before readers see agent writes"
          name="requireReview"
          value={
            settings.publishing
              ? settings.publishing.requireReview
                ? 'on'
                : 'off'
              : null
          }
          options={[
            ['on', 'On'],
            ['off', 'Off'],
          ]}
          inherited={inheritedLabel(
            effective,
            'publishing',
            effective?.publishing.requireReview ? 'On' : 'Off'
          )}
          disabled={disabled}
        />
        <Field
          label="Agents may publish"
          name="agentPublish"
          value={
            settings.agentRights
              ? settings.agentRights.publish
                ? 'on'
                : 'off'
              : null
          }
          options={[
            ['on', 'Yes'],
            ['off', 'No, agents save drafts'],
          ]}
          inherited={inheritedLabel(
            effective,
            'agentRights',
            effective?.agentRights.publish ? 'Yes' : 'No, agents save drafts'
          )}
          disabled={disabled}
        />
        <Field
          label="Default visibility"
          name="defaultVisibility"
          value={settings.defaultVisibility}
          options={Object.entries(VISIBILITY_LABELS)}
          inherited={inheritedLabel(
            effective,
            'defaultVisibility',
            effective ? VISIBILITY_LABELS[effective.defaultVisibility] : ''
          )}
          disabled={disabled}
        />
      </div>
      {scopeLabel === 'organization' ? (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="text-fg text-small font-semibold">
            Floor for projects
          </legend>
          <label className="text-caption grid gap-1">
            Weakest enforcement a project may choose
            <select
              name="floorEnforcement"
              defaultValue={record.floor?.enforcement ?? INHERIT}
              disabled={disabled}
              className={fieldClass}
            >
              <option value={INHERIT}>Built-in default: Advisory</option>
              <option value="advisory">Advisory</option>
              <option value="required">Required</option>
              <option value="strict">Strict</option>
            </select>
          </label>
          <label className="text-caption grid gap-1">
            Narrowest scope a project may choose
            <select
              name="floorScope"
              defaultValue={record.floor?.scope ?? 'contracts'}
              disabled={disabled}
              className={fieldClass}
            >
              <option value="contracts">Public contracts</option>
              <option value="all">Every required page</option>
            </select>
          </label>
          <label className="text-caption flex items-center gap-2">
            <input
              type="checkbox"
              name="allowDisabled"
              defaultChecked={record.floor?.allowDisabled ?? false}
              disabled={disabled}
            />
            Projects may disable documentation
          </label>
        </fieldset>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger text-caption">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="text-fg-muted text-caption">
          Saved.
        </p>
      ) : null}
      {canEdit ? (
        <Button
          variant={null}
          size={null}
          loading={busy}
          type="submit"

          className="rounded-control bg-accent text-on-accent text-caption w-fit px-3 py-2"
        >
          Save documentation settings
        </Button>
      ) : (
        <p className="text-fg-muted text-caption">
          You can view these settings; editing needs{' '}
          {scopeLabel === 'organization' ? 'settings' : 'project'} edit access.
        </p>
      )}
    </form>
  )
}
