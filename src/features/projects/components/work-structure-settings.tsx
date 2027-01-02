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
import { createContext, use, useState, type FormEvent } from 'react'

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
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { completeColumns } from '@/design-system/data/complete-table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { CompleteList } from '@/features/lists/complete-list'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { OrganizationDefinitionEditor } from './organization-definition-editor'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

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

type Item = WorkItemType | WorkflowState | Goal | CustomField
type Kind = Props['kind']

const TITLES = {
  'work-item-types': 'Work item types',
  'workflow-states': 'Workflow states',
  goals: 'Goals',
  'custom-fields': 'Custom fields',
} as const

const nameOf = (item: Item) => ('label' in item ? item.label : item.name)

/** The one line that tells rows of a kind apart. */
const kindOf = (item: Item) =>
  'fieldType' in item
    ? item.fieldType
    : 'category' in item
      ? item.category
      : 'status' in item
        ? item.status
        : null

/** What the table's cells need from the page, so the columns are made once. */
const RowActions = createContext<{
  pending: boolean
  remove: (id: string) => void
}>({ pending: false, remove: () => {} })

function ItemActions({ item }: { item: Item }) {
  const { pending, remove } = use(RowActions)
  if ('hierarchyLevel' in item)
    return (
      <OrganizationDefinitionEditor
        record="work item type"
        initial={{
          name: item.name,
          description: item.description,
          position: item.position,
          color: item.color,
        }}
        maxName={120}
        archiveDisabled={item.isDefault}
        onSave={(patch) => workItemTypesClient.update(item.id, patch)}
        onArchive={() => workItemTypesClient.delete(item.id)}
      />
    )
  if ('fieldType' in item)
    return (
      <OrganizationDefinitionEditor
        record="custom field"
        initial={{
          name: item.label,
          description: item.description,
          position: item.position,
          required: item.required,
        }}
        maxName={120}
        onSave={({ name, description, position, required }) =>
          customFieldsClient.update(item.id, {
            ...(name !== undefined ? { label: name } : {}),
            ...(description !== undefined ? { description } : {}),
            ...(position !== undefined ? { position } : {}),
            ...(required !== undefined ? { required } : {}),
          })
        }
        onArchive={() => customFieldsClient.delete(item.id)}
      />
    )
  return (
    <ActionButton
      type="button"
      variant="secondary"
      size="sm"
      busy={pending}
      disabled={'isDefault' in item && item.isDefault}
      onClick={() => remove(item.id)}
    >
      Remove
    </ActionButton>
  )
}

const columnsFor = (detail: string | null) =>
  completeColumns<Item>([
    { id: 'name', label: 'Name', value: nameOf, cell: nameOf },
    {
      id: 'key',
      label: 'Key',
      value: (item) => item.key,
      cellClassName: 'font-mono',
      cell: (item) => item.key,
    },
    ...(detail
      ? [{ id: 'detail', label: detail, value: kindOf, cell: kindOf }]
      : []),
    {
      id: 'actions',
      label: 'Actions',
      cellClassName: 'py-2 whitespace-normal',
      cell: (item) => <ItemActions item={item} />,
    },
  ])

const COLUMNS: Record<Kind, ReturnType<typeof columnsFor>> = {
  'work-item-types': columnsFor(null),
  'workflow-states': columnsFor('Category'),
  goals: columnsFor('Status'),
  'custom-fields': columnsFor('Field type'),
}

const listCopy = (title: string) => ({
  section: title,
  noun: title.toLowerCase(),
  empty: { title: `No ${title.toLowerCase()} yet.` },
  noResults: { title: `No ${title.toLowerCase()} match` },
})

const listSearch = (title: string) => ({
  placeholder: `Search ${title.toLowerCase()}…`,
  text: (item: Item) => `${nameOf(item)} ${item.key}`,
})

const LISTS: Record<
  Kind,
  { copy: ReturnType<typeof listCopy>; search: ReturnType<typeof listSearch> }
> = Object.fromEntries(
  Object.entries(TITLES).map(([kind, title]) => [
    kind,
    { copy: listCopy(title), search: listSearch(title) },
  ])
) as Record<
  Kind,
  { copy: ReturnType<typeof listCopy>; search: ReturnType<typeof listSearch> }
>

export function WorkStructureSettings(props: Props) {
  const unsaved = useUnsavedChanges()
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

  const title = TITLES[props.kind]
  const [managing, setManaging] = useState<Item | null>(null)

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
    unsaved.markClean()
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
        {...unsaved.formProps}
        onSubmit={onSubmit}
        className="flex max-w-2xl min-w-0 flex-col gap-3"
      >
        {unsaved.prompt}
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
                <RecordSelect
                  kind="project"
                  id="project"
                  value={goalProjectId}
                  onValueChange={(next) => setGoalProjectId(next)}
                  options={props.projects.map((item) => ({
                    value: item.id,
                    name: item.name,
                  }))}
                  placeholder="Select a project…"
                />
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

                loading={pending}
                disabled={
                  !name.trim() ||
                  (props.kind === 'goals' && !goalProjectId) ||
                  (props.kind === 'custom-fields' &&
                    optionField &&
                    !optionsText.trim())
                }
              >
                Add
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
      <RowActions value={{ pending, remove: (id) => void remove(id) }}>
        <CompleteList<Item>
          surface="page"
          resource={`projects.${props.kind}`}
          copy={LISTS[props.kind].copy}
          rows={props.items}
          columns={COLUMNS[props.kind]}
          search={LISTS[props.kind].search}
          phoneRow={{
            primary: nameOf,
            secondary: (item) => [item.key, kindOf(item)],
            actions: (item) => [
              { label: 'Manage', onSelect: () => setManaging(item) },
            ],
          }}
        />
        <Dialog
          open={managing !== null}
          onOpenChange={(open) => {
            if (!open) setManaging(null)
          }}
        >
          <DialogContent>
            {managing ? (
              <>
                <DialogHeader>
                  <DialogTitle>{nameOf(managing)}</DialogTitle>
                </DialogHeader>
                <ItemActions item={managing} />
              </>
            ) : null}
          </DialogContent>
        </Dialog>
      </RowActions>
    </div>
  )
}
