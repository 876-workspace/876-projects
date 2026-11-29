'use client'

import type { Layout, LayoutEntity } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { layoutsClient } from '@/lib/client'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsLayoutEditor } from './layout-editor.js'

type EntityOption = 'project' | 'goal' | 'work-item'

function isBuiltInEntity(entity: LayoutEntity): entity is EntityOption {
  return (
    entity === 'project' || entity === 'goal' || entity === 'work-item'
  )
}

type TypeOption = { id: string; key: string; name: string }

type AvailableField = { fieldKey: string; label: string }

type Props = {
  mode: 'create' | 'edit'
  layout: Layout
  workItemTypes: readonly TypeOption[]
  availableByEntity: Record<EntityOption, readonly AvailableField[]>
}

/**
 * Name/entity/type live in this form; sections and rules live in the
 * `ProjectsLayoutEditor`, which posts them back as a `definition` hidden
 * input — exactly what the API stores.
 */
export function LayoutForm({
  mode,
  layout,
  workItemTypes,
  availableByEntity,
}: Props) {
  const router = useRouter()
  const [name, setName] = useState(layout.name)
  const [entity, setEntity] = useState<LayoutEntity>(layout.entity)
  const [workItemTypeId, setWorkItemTypeId] = useState(
    layout.workItemTypeId ?? ''
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  const editing = mode === 'edit'
  const showType = entity === 'work-item'

  // Custom-module layouts are edited from their module's settings, which
  // supply that module's fields; this form only knows the built-in entities.
  const availableFields = isBuiltInEntity(entity)
    ? [...availableByEntity[entity]]
    : []

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || pending) return

    const data = new FormData(event.currentTarget)
    const rawDefinition = String(data.get('definition') ?? '')
    let definition: { sections: unknown; rules?: unknown }
    try {
      definition = JSON.parse(rawDefinition) as typeof definition
    } catch {
      setError({
        code: 'projects/layout-invalid',
        message: 'The layout definition could not be read.',
      })
      return
    }

    setPending(true)
    setError(null)
    const result =
      editing && layout.id
        ? await layoutsClient.update(layout.id, {
            name: name.trim(),
            definition: definition as never,
          })
        : await layoutsClient.create({
            entity,
            ...(showType && workItemTypeId ? { workItemTypeId } : {}),
            name: name.trim(),
            definition: definition as never,
          })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/layout-save-failed',
          message: 'The layout could not be saved.',
        }
      )
      return
    }

    router.push('/settings/layouts')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-4xl flex-col gap-5">
      {error ? (
        <ProjectsNotice
          title={editing ? 'Layout not updated' : 'Layout not created'}
          description={error.message}
        />
      ) : null}

      <ProjectsCard className="flex flex-col gap-5">
        <ProjectsSectionHeading
          title={editing ? 'Edit layout' : 'New layout'}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectsFormRow label="Name" htmlFor="layout-name" required>
            <ProjectsInput
              id="layout-name"
              name="layout-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Default project layout"
              autoFocus
            />
          </ProjectsFormRow>
          {!editing ? (
            <ProjectsFormRow
              label="Applies to"
              htmlFor="layout-entity"
              required
            >
              <ProjectsNativeSelect
                id="layout-entity"
                name="layout-entity"
                value={entity}
                onChange={(event) => {
                  setEntity(event.target.value as LayoutEntity)
                  setWorkItemTypeId('')
                }}
                className="w-full"
              >
                <option value="project">Projects</option>
                <option value="goal">Goals</option>
                <option value="work-item">Work items</option>
              </ProjectsNativeSelect>
            </ProjectsFormRow>
          ) : null}
        </div>

        {!editing && showType ? (
          <ProjectsFormRow label="Work item type" htmlFor="layout-type">
            <ProjectsNativeSelect
              id="layout-type"
              name="layout-type"
              value={workItemTypeId}
              onChange={(event) => setWorkItemTypeId(event.target.value)}
              className="w-full"
            >
              <option value="">All work item types (entity default)</option>
              {workItemTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </ProjectsNativeSelect>
          </ProjectsFormRow>
        ) : null}
      </ProjectsCard>

      <ProjectsLayoutEditor
        initial={layout}
        availableFields={availableFields}
      />

      <div className="flex justify-end gap-2 pt-2">
        <ProjectsButton
          type="button"
          variant="secondary"
          onClick={() => router.back()}
          disabled={pending}
        >
          Cancel
        </ProjectsButton>
        <ProjectsButton type="submit" disabled={!name.trim() || pending}>
          {pending ? 'Saving…' : editing ? 'Save changes' : 'Create layout'}
        </ProjectsButton>
      </div>
    </form>
  )
}
