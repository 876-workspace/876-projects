'use client'

import type {
  CustomField,
  Milestone,
  Project,
  WorkItemType,
  WorkflowState,
} from '@876/projects/contracts'
import type { ClientAppError } from '@876/core/client'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import {
  customFieldsClient,
  milestonesClient,
  workItemTypesClient,
  workflowStatesClient,
} from '@/lib/client'

type Props =
  | {
      kind: 'work-item-types'
      items: WorkItemType[]
      initialError?: ClientAppError | null
    }
  | {
      kind: 'workflow-states'
      items: WorkflowState[]
      initialError?: ClientAppError | null
    }
  | {
      kind: 'milestones'
      items: Milestone[]
      projects: Project[]
      initialError?: ClientAppError | null
    }
  | {
      kind: 'custom-fields'
      items: CustomField[]
      workItemTypes: WorkItemType[]
      initialError?: ClientAppError | null
    }

type CustomFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'select'
  | 'multi-select'
  | 'user'
  | 'url'

const CUSTOM_FIELD_TYPES: readonly CustomFieldType[] = [
  'text',
  'textarea',
  'number',
  'decimal',
  'boolean',
  'date',
  'select',
  'multi-select',
  'user',
  'url',
]

function keyFromName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function SettingsError({ error }: { error: ClientAppError | null }) {
  return error ? (
    <ProjectsNotice title="Settings not saved" description={error.message} />
  ) : null
}

function optionInput(value: string) {
  const options = value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((label) => ({ key: keyFromName(label), label }))
  const keys = options.map((option) => option.key)
  const valid =
    options.length > 0 &&
    options.every((option) => option.key.length > 0) &&
    new Set(keys).size === keys.length
  return { options, valid }
}

export function WorkStructureSettings(props: Props) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [color, setColor] = useState('#6b7280')
  const [milestoneProjectId, setMilestoneProjectId] = useState('')
  const [fieldType, setFieldType] = useState<CustomFieldType>('text')
  const [optionsText, setOptionsText] = useState('')
  const [required, setRequired] = useState(false)
  const [typeIds, setTypeIds] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(
    props.initialError ?? null
  )

  const title = {
    'work-item-types': 'Work item types',
    'workflow-states': 'Workflow states',
    milestones: 'Milestones',
    'custom-fields': 'Custom fields',
  }[props.kind]

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || !keyFromName(key || name) || pending) return

    const resourceKey = keyFromName(key || name)
    const isOptionField = fieldType === 'select' || fieldType === 'multi-select'
    const parsedOptions = optionInput(optionsText)
    if (
      props.kind === 'custom-fields' &&
      isOptionField &&
      !parsedOptions.valid
    ) {
      setError({
        code: 'projects/custom-field-options-invalid',
        message: 'Add at least one option and make every option unique.',
      })
      return
    }

    setPending(true)
    setError(null)
    let result
    if (props.kind === 'work-item-types') {
      result = await workItemTypesClient.create({
        key: resourceKey,
        name: name.trim(),
        iconKey: 'circle',
        color,
      })
    } else if (props.kind === 'workflow-states') {
      result = await workflowStatesClient.create({
        key: resourceKey,
        name: name.trim(),
        category: 'unstarted',
        color,
      })
    } else if (props.kind === 'milestones') {
      result = await milestonesClient.create({
        key: resourceKey,
        name: name.trim(),
        projectId: milestoneProjectId,
      })
    } else {
      result = await customFieldsClient.create({
        key: resourceKey,
        label: name.trim(),
        fieldType,
        ...(isOptionField ? { options: parsedOptions.options } : {}),
        required,
        typeIds,
      })
    }
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setName('')
    setKey('')
    setMilestoneProjectId('')
    setFieldType('text')
    setOptionsText('')
    setRequired(false)
    setTypeIds([])
    router.refresh()
  }

  async function remove(id: string) {
    if (pending) return
    setPending(true)
    setError(null)
    const result =
      props.kind === 'work-item-types'
        ? await workItemTypesClient.delete(id)
        : props.kind === 'workflow-states'
          ? await workflowStatesClient.delete(id)
          : props.kind === 'milestones'
            ? await milestonesClient.delete(id)
            : await customFieldsClient.delete(id)
    setPending(false)
    if (result.error) setError(result.error)
    else router.refresh()
  }

  const optionField = fieldType === 'select' || fieldType === 'multi-select'

  return (
    <div className="flex flex-col gap-6">
      <SettingsError error={error} />
      <form
        onSubmit={onSubmit}
        className="flex max-w-2xl min-w-0 flex-col gap-3"
      >
        <ProjectsCard className="flex flex-col gap-3">
          <ProjectsSectionHeading
            title={`Add ${title.toLowerCase().replace(/s$/, '')}`}
          />
          <ProjectsFormRow label="Name" htmlFor="name" required>
            <ProjectsInput
              id="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </ProjectsFormRow>
          <ProjectsFormRow label="Key" htmlFor="key">
            <ProjectsInput
              id="key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder={keyFromName(name) || 'auto-generated'}
            />
          </ProjectsFormRow>
          {props.kind === 'milestones' ? (
            <ProjectsFormRow label="Project" htmlFor="project" required>
              <ProjectsNativeSelect
                id="project"
                value={milestoneProjectId}
                onChange={(event) => setMilestoneProjectId(event.target.value)}
                className="w-full"
              >
                <option value="">Select a project…</option>
                {props.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </ProjectsNativeSelect>
            </ProjectsFormRow>
          ) : props.kind === 'custom-fields' ? (
            <>
              <ProjectsFormRow label="Field type" htmlFor="field-type" required>
                <ProjectsNativeSelect
                  id="field-type"
                  value={fieldType}
                  onChange={(event) =>
                    setFieldType(event.target.value as CustomFieldType)
                  }
                  className="w-full"
                >
                  {CUSTOM_FIELD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </ProjectsNativeSelect>
              </ProjectsFormRow>
              {optionField ? (
                <ProjectsFormRow label="Options" htmlFor="options" required>
                  <ProjectsTextarea
                    id="options"
                    value={optionsText}
                    onChange={(event) => setOptionsText(event.target.value)}
                    placeholder="One option per line"
                    rows={3}
                  />
                </ProjectsFormRow>
              ) : null}
              <ProjectsFormRow label="Required" htmlFor="required">
                <input
                  id="required"
                  type="checkbox"
                  checked={required}
                  onChange={(event) => setRequired(event.target.checked)}
                  className="border-line-strong accent-primary size-4 cursor-pointer rounded"
                />
              </ProjectsFormRow>
              <ProjectsFormRow label="Applies to">
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {props.workItemTypes.map((type) => (
                    <label
                      key={type.id}
                      className="text-fg flex cursor-pointer items-center gap-2 text-[12.5px]"
                    >
                      <input
                        type="checkbox"
                        checked={typeIds.includes(type.id)}
                        className="border-line-strong accent-primary size-4 cursor-pointer rounded"
                        onChange={(event) =>
                          setTypeIds((current) =>
                            event.target.checked
                              ? [...current, type.id]
                              : current.filter((id) => id !== type.id)
                          )
                        }
                      />
                      {type.name}
                    </label>
                  ))}
                </div>
              </ProjectsFormRow>
            </>
          ) : (
            <ProjectsFormRow label="Color" htmlFor="color">
              <ProjectsInput
                id="color"
                type="color"
                value={color}
                onChange={(event) => setColor(event.target.value)}
                className="h-9 w-16"
              />
            </ProjectsFormRow>
          )}
          <div className="flex justify-end">
            <ProjectsButton
              type="submit"

              disabled={
                !name.trim() ||
                pending ||
                (props.kind === 'milestones' && !milestoneProjectId) ||
                (props.kind === 'custom-fields' &&
                  optionField &&
                  !optionsText.trim())
              }
            >
              {pending ? 'Saving…' : 'Add'}
            </ProjectsButton>
          </div>
        </ProjectsCard>
      </form>
      <ProjectsTableCard
        title={title}
        footer={`${props.items.length} ${title.toLowerCase()} in this view`}
      >
        <div className="divide-line divide-y">
          {props.items.length === 0 ? (
            <p className="text-fg-muted py-12 text-center text-[12.5px]">
              No {title.toLowerCase()} yet.
            </p>
          ) : (
            props.items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div>
                  <p className="text-fg text-[12.5px] font-medium">
                    {'label' in item ? item.label : item.name}
                  </p>
                  <p className="text-fg-muted text-xs">{item.key}</p>
                  {'fieldType' in item ? (
                    <p className="text-fg-muted text-xs">{item.fieldType}</p>
                  ) : null}
                  {'category' in item ? (
                    <p className="text-fg-muted text-xs">{item.category}</p>
                  ) : null}
                  {'status' in item ? (
                    <p className="text-fg-muted text-xs">{item.status}</p>
                  ) : null}
                </div>
                <ProjectsButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pending || ('isDefault' in item && item.isDefault)}
                  onClick={() => remove(item.id)}
                >
                  Remove
                </ProjectsButton>
              </div>
            ))
          )}
        </div>
      </ProjectsTableCard>
    </div>
  )
}
