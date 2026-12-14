'use client'

import type {
  CustomField,
  Goal,
  Project,
  WorkItemType,
  WorkflowState,
} from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import {
  customFieldsClient,
  goalsClient,
  workItemTypesClient,
  workflowStatesClient,
} from '@/lib/client'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { OrganizationDefinitionEditor } from './organization-definition-editor'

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
      kind: 'goals'
      items: Goal[]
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
    <Callout tone="negative" role="alert" label="Settings not saved">
      {error.message}
    </Callout>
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
  const [goalProjectId, setGoalProjectId] = useState('')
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
    goals: 'Goals',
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
    } else if (props.kind === 'goals') {
      result = await goalsClient.create({
        key: resourceKey,
        name: name.trim(),
        projectId: goalProjectId,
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
    setGoalProjectId('')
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
          : props.kind === 'goals'
            ? await goalsClient.delete(id)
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
        <Card>
          <CardHeader>
            <CardTitle
              role="heading"
              aria-level={2}
            >{`Add ${title.toLowerCase().replace(/s$/, '')}`}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <FormRow label="Name" htmlFor="name" required>
              <Input
                id="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </FormRow>
            <FormRow label="Key" htmlFor="key">
              <Input
                id="key"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder={keyFromName(name) || 'auto-generated'}
              />
            </FormRow>
            {props.kind === 'goals' ? (
              <FormRow label="Project" htmlFor="project" required>
                <NativeSelect
                  id="project"
                  value={goalProjectId}
                  onChange={(event) => setGoalProjectId(event.target.value)}
                  className="w-full"
                >
                  <option value="">Select a project…</option>
                  {props.projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </NativeSelect>
              </FormRow>
            ) : props.kind === 'custom-fields' ? (
              <>
                <FormRow label="Field type" htmlFor="field-type" required>
                  <NativeSelect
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
                  </NativeSelect>
                </FormRow>
                {optionField ? (
                  <FormRow label="Options" htmlFor="options" required>
                    <Textarea
                      id="options"
                      value={optionsText}
                      onChange={(event) => setOptionsText(event.target.value)}
                      placeholder="One option per line"
                      rows={3}
                    />
                  </FormRow>
                ) : null}
                <FormRow label="Required" htmlFor="required">
                  <input
                    id="required"
                    type="checkbox"
                    checked={required}
                    onChange={(event) => setRequired(event.target.checked)}
                    className="border-line-strong accent-primary size-4 cursor-pointer rounded"
                  />
                </FormRow>
                <FormRow label="Applies to">
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {props.workItemTypes.map((type) => (
                      <label
                        key={type.id}
                        className="text-fg text-small flex cursor-pointer items-center gap-2"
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
                </FormRow>
              </>
            ) : (
              <FormRow label="Color" htmlFor="color">
                <Input
                  id="color"
                  type="color"
                  value={color}
                  onChange={(event) => setColor(event.target.value)}
                  className="h-9 w-16"
                />
              </FormRow>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"

                disabled={
                  !name.trim() ||
                  pending ||
                  (props.kind === 'goals' && !goalProjectId) ||
                  (props.kind === 'custom-fields' &&
                    optionField &&
                    !optionsText.trim())
                }
              >
                {pending ? 'Saving…' : 'Add'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="divide-line divide-y">
            {props.items.length === 0 ? (
              <p className="text-fg-muted text-small py-12 text-center">
                No {title.toLowerCase()} yet.
              </p>
            ) : (
              props.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-4 py-3"
                >
                  <div>
                    <p className="text-fg text-small font-medium">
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
                  {props.kind === 'work-item-types' && 'hierarchyLevel' in item ? (
                    <OrganizationDefinitionEditor
                      record="work item type"
                      initial={{ name: item.name, description: item.description, position: item.position, color: item.color }}
                      maxName={120}
                      archiveDisabled={item.isDefault}
                      onSave={(patch) => workItemTypesClient.update(item.id, patch)}
                      onArchive={() => workItemTypesClient.delete(item.id)}
                    />
                  ) : props.kind === 'custom-fields' && 'fieldType' in item ? (
                    <OrganizationDefinitionEditor
                      record="custom field"
                      initial={{ name: item.label, description: item.description, position: item.position, required: item.required }}
                      maxName={120}
                      onSave={({ name, description, position, required }) => customFieldsClient.update(item.id, {
                        ...(name !== undefined ? { label: name } : {}),
                        ...(description !== undefined ? { description } : {}),
                        ...(position !== undefined ? { position } : {}),
                        ...(required !== undefined ? { required } : {}),
                      })}
                      onArchive={() => customFieldsClient.delete(item.id)}
                    />
                  ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={
                      pending || ('isDefault' in item && item.isDefault)
                    }
                    onClick={() => remove(item.id)}
                  >
                    Remove
                  </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {`${props.items.length} ${title.toLowerCase()} in this view`}
        </CardFooter>
      </Card>
    </div>
  )
}
