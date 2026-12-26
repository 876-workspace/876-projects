'use client'

import { ProjectsLayoutRenderer } from './layout-renderer.js'
import type { Layout, LayoutValues } from '@876/projects/layout-rules'
import type { ProjectCustomField } from '@876/projects/contracts'
import type { SerializedTeam } from '@876/projects/teams'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useMemo, useState, type FormEvent } from 'react'

import { projectCustomFieldsClient, projectsClient } from '@/lib/client'

import { CreateResourceForm } from './create-resource-form.js'
import {
  customFieldInputValue,
  descriptorLabel,
  isLayoutRuleError,
  layoutRuleErrorTitle,
  layoutText,
  layoutTextOrNull,
  missingLayoutFields,
  projectLayoutDescriptors,
  projectToLayoutValues,
  readLayoutFormValues,
} from './layout-form-helpers.js'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'
import { EntitySelect } from '@/design-system/adaptive/pickers/entity-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function NewProjectForm({
  layout = null,
  customFields = [],
  leadTeams = [],
}: {
  /** Server-resolved layout; when present the fields render through it. */
  layout?: Layout | null
  customFields?: readonly ProjectCustomField[]
  leadTeams?: readonly Pick<SerializedTeam, 'id' | 'name' | 'key'>[]
}) {
  if (layout === null) {
    return (
      <CreateResourceForm
        nameLabel="Name"
        namePlaceholder="Console Revamp"
        hint="The issue key is derived from the name — CONSOL-1, CONSOL-2 — and cannot be changed once issues exist."
        leadTeams={leadTeams}
        submit={({ name, description, leadTeamId }) =>
          projectsClient.create({
            name,
            description,
            ...(leadTeamId ? { leadTeamId } : {}),
          })
        }
        redirectTo={(created) => `/projects/${created.id}`}
      />
    )
  }

  return (
    <NewProjectLayoutForm
      layout={layout}
      customFields={customFields}
      leadTeams={leadTeams}
    />
  )
}

function NewProjectLayoutForm({
  layout,
  customFields,
  leadTeams,
}: {
  layout: Layout
  customFields: readonly ProjectCustomField[]
  leadTeams: readonly Pick<SerializedTeam, 'id' | 'name' | 'key'>[]
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [ruleFields, setRuleFields] = useState<string[]>([])
  const [leadTeamId, setLeadTeamId] = useState('')

  const descriptors = useMemo(
    () => projectLayoutDescriptors(customFields),
    [customFields]
  )
  const seed = useMemo<LayoutValues>(() => projectToLayoutValues(), [])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const formValues = readLayoutFormValues(event.currentTarget, layout)

    const formName = layoutText(formValues.title)
    if (!formName) {
      setRuleFields(['title'])
      setError({
        code: 'projects/layout-required-fields',
        message: `${layoutRuleErrorTitle('projects/layout-required-fields')} Missing: Name`,
      })
      return
    }
    const missing = missingLayoutFields(layout, formValues)
    if (missing.length > 0) {
      setRuleFields(missing)
      setError({
        code: 'projects/layout-required-fields',
        message: `${layoutRuleErrorTitle('projects/layout-required-fields')} Missing: ${missing.map((field) => descriptorLabel(descriptors, field)).join(', ')}`,
      })
      return
    }

    setPending(true)
    setError(null)
    setRuleFields([])

    const result = await projectsClient.create({
      name: formName,
      description: layoutTextOrNull(formValues.description),
      ...(leadTeamId ? { leadTeamId } : {}),
    })

    if (result.error || !result.data) {
      setPending(false)
      if (isLayoutRuleError(result.error?.code)) {
        const serverMissing = missingLayoutFields(layout, formValues)
        setRuleFields(serverMissing)
        setError({
          code: result.error?.code ?? 'projects/layout-required-fields',
          message:
            `${layoutRuleErrorTitle(result.error?.code)}${serverMissing.length > 0 ? ` Missing: ${serverMissing.map((field) => descriptorLabel(descriptors, field)).join(', ')}` : ''} ${result.error?.message ?? ''}`.trim(),
        })
      } else {
        setError({
          code: result.error?.code ?? 'projects/create-failed',
          message: result.error?.message ?? 'Something went wrong.',
        })
      }
      return
    }

    const fieldByKey = new Map(
      customFields.map((field) => [`cf:${field.key}`, field])
    )
    const writes = [...fieldByKey.entries()].flatMap(([fieldKey, field]) => {
      const raw = formValues[fieldKey]
      if (
        raw === undefined ||
        raw === null ||
        raw === '' ||
        (Array.isArray(raw) && raw.length === 0)
      )
        return []
      return [
        {
          fieldId: field.id,
          value: customFieldInputValue(field.fieldType, raw),
        },
      ]
    })

    if (writes.length > 0) {
      const valuesResult = await projectCustomFieldsClient.values.set(
        result.data.id,
        writes
      )
      if (valuesResult.error) {
        setPending(false)
        setError(valuesResult.error)
        return
      }
    }

    setPending(false)
    unsaved.markClean()
    router.push(`/projects/${result.data.id}`)
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-2xl flex-col gap-4"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Project not created">
          {error.message}
        </Callout>
      ) : null}
      {ruleFields.length > 0 ? (
        <ul
          aria-label="Fields to complete"
          className="text-fg text-small flex flex-col gap-1"
        >
          {ruleFields.map((fieldKey) => (
            <li key={fieldKey}>{descriptorLabel(descriptors, fieldKey)}</li>
          ))}
        </ul>
      ) : null}
      <p className="text-fg-muted text-small">
        The issue key is derived from the name — CONSOL-1, CONSOL-2 — and cannot
        be changed once issues exist.
      </p>
      {leadTeams.length > 0 ? (
        <label className="text-fg text-small flex flex-col gap-1">
          <span>Lead Team</span>
          <EntitySelect
            kind="team"
            name="leadTeamId"
            required
            value={leadTeamId}
            onValueChange={(next) => setLeadTeamId(next)}
            options={leadTeams.map((item) => ({
              value: item.id,
              name: `${item.name} (${item.key})`,
            }))}
            placeholder="Choose a lead Team"
          />
        </label>
      ) : null}
      <ProjectsLayoutRenderer
        layout={layout}
        fields={descriptors}
        values={seed}
      />
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => unsaved.requestLeave(() => router.back())}
        >
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          Create
        </Button>
      </div>
    </form>
  )
}
