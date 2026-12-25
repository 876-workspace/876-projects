'use client'

import { useId, useState } from 'react'
import type { PreferenceScopeType, ResolvedPreference } from '@876/projects'
import {
  AGENT_TYPE_KEYS,
  AGENT_TYPES,
  agentTypesPreferenceSchema,
  describeAgentType,
  resolveAgentType,
  type AgentTypeEdits,
  type AgentTypeKey,
  type AgentTypesPreference,
} from '@876/projects/agent-types'
import { SectionHeading } from '@/components/patterns/section'
import { Card } from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Switch } from '@/design-system/forms/switch'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/design-system/overlays/sheet'
import { sourceLabel } from './source-label.js'

export const AGENT_TYPES_KEY = 'delegation.agentTypes'

type Custom = NonNullable<AgentTypesPreference['custom']>[number]

/** What an edit sheet changes: one built-in type, one custom type, or a new one. */
type Editing =
  | { kind: 'built-in'; key: AgentTypeKey }
  | { kind: 'custom'; key: string }
  | { kind: 'new' }

export interface AgentTypesSectionProps {
  resolved?: ResolvedPreference | null
  scope: { type: PreferenceScopeType; id: string; projectId?: string }
  canEdit: boolean
  returnTo: string
}

/**
 * Settings > Agents & planning > Agent types: every type with what it may
 * do, and a sheet to change one. Without `settings.edit` it is a list only;
 * the API refuses the change either way.
 */
export function AgentTypesSection({
  resolved,
  scope,
  canEdit,
  returnTo,
}: AgentTypesSectionProps) {
  const parsed = agentTypesPreferenceSchema.safeParse(resolved?.value ?? {})
  const value: AgentTypesPreference = parsed.success ? parsed.data : {}
  const [editing, setEditing] = useState<Editing | null>(null)
  const locked = Boolean(resolved?.lockedBy)
  const editable = canEdit && !locked
  const rows = [
    ...AGENT_TYPE_KEYS.map((key) => ({
      editing: { kind: 'built-in', key } as Editing,
      id: key,
    })),
    ...(value.custom ?? []).map((custom) => ({
      editing: { kind: 'custom', key: custom.key } as Editing,
      id: custom.key,
    })),
  ]
  const source = sourceLabel(
    resolved ?? {
      source: 'default',
      lockedBy: null,
      key: AGENT_TYPES_KEY,
      value: {},
      sourceScopeId: null,
      revision: null,
      enforced: true,
    }
  )

  return (
    <div className="flex flex-col gap-2">
      <SectionHeading title="Agent types" detail={source} />
      <Card className="gap-0 py-0">
        <ul className="divide-line divide-y">
          {rows.map((row) => {
            const resolvedType = resolveAgentType(row.id, value)
            if (!('type' in resolvedType)) return null
            const type = resolvedType.type
            return (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-small text-fg font-medium">
                      {type.name}
                    </span>
                    <span className="text-caption text-fg-muted font-normal">
                      {type.key === type.base
                        ? type.key
                        : `${type.key}, based on ${AGENT_TYPES[type.base].name}`}
                    </span>
                  </div>
                  <p className="text-caption text-fg-muted mt-1">
                    {[
                      describeAgentType(type),
                      type.route ? `route ${type.route}` : null,
                      type.extraInstructions ? 'extra instructions' : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
                {editable ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditing(row.editing)}
                  >
                    Edit
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      </Card>
      {editable ? (
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setEditing({ kind: 'new' })}
          >
            Add type
          </Button>
        </div>
      ) : null}
      <Sheet
        open={editing !== null}
        onOpenChange={(open) => (open ? null : setEditing(null))}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {editing ? (
            <AgentTypeForm
              key={JSON.stringify(editing)}
              editing={editing}
              value={value}
              resolved={resolved}
              scope={scope}
              returnTo={returnTo}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}

const EDIT_CHOICES: { value: AgentTypeEdits; label: string }[] = [
  { value: 'all', label: 'Edits files' },
  { value: 'plans', label: 'Edits plans/ only' },
  { value: 'docs', label: 'Edits docs and records only' },
  { value: 'none', label: 'Does not edit files' },
]

/** The edits a custom type may choose: its base's, or none. */
const editChoicesFor = (base: AgentTypeKey) =>
  EDIT_CHOICES.filter(
    (choice) =>
      choice.value === 'none' ||
      choice.value === AGENT_TYPES[base].edits ||
      AGENT_TYPES[base].edits === 'all'
  )

/** The preference with one type's changes in place, for the form's hidden value. */
export function withTypeChange(
  value: AgentTypesPreference,
  editing: Editing,
  change: {
    instructions: string
    route: string
    needsPackages: boolean
    custom?: Omit<Custom, 'instructions' | 'route' | 'needsPackages'>
  }
): AgentTypesPreference {
  const fields = {
    ...(change.instructions.trim()
      ? { instructions: change.instructions.trim() }
      : {}),
    ...(change.route.trim() ? { route: change.route.trim() } : {}),
  }
  if (editing.kind === 'built-in') {
    const base = AGENT_TYPES[editing.key]
    const next = {
      ...fields,
      ...(change.needsPackages !== base.needsPackages
        ? { needsPackages: change.needsPackages }
        : {}),
    }
    const types = { ...value.types }
    if (Object.keys(next).length) types[editing.key] = next
    else delete types[editing.key]
    return { ...value, types }
  }
  const custom: Custom = {
    ...change.custom!,
    ...fields,
    needsPackages: change.needsPackages,
  }
  const others = (value.custom ?? []).filter((entry) =>
    editing.kind === 'custom' ? entry.key !== editing.key : true
  )
  return { ...value, custom: [...others, custom] }
}

function AgentTypeForm({
  editing,
  value,
  resolved,
  scope,
  returnTo,
}: {
  editing: Editing
  value: AgentTypesPreference
  resolved?: ResolvedPreference | null
  scope: AgentTypesSectionProps['scope']
  returnTo: string
}) {
  const id = useId()
  const existing =
    editing.kind === 'custom'
      ? value.custom?.find((entry) => entry.key === editing.key)
      : undefined
  const builtIn =
    editing.kind === 'built-in' ? value.types?.[editing.key] : undefined
  const [key, setKey] = useState(existing?.key ?? '')
  const [name, setName] = useState(existing?.name ?? '')
  const [base, setBase] = useState<AgentTypeKey>(existing?.base ?? 'reviewer')
  const [commits, setCommits] = useState(existing?.commits ?? false)
  const [edits, setEdits] = useState<AgentTypeEdits>(
    existing?.edits ?? AGENT_TYPES[existing?.base ?? 'reviewer'].edits
  )
  const [instructions, setInstructions] = useState(
    existing?.instructions ?? builtIn?.instructions ?? ''
  )
  const [route, setRoute] = useState(existing?.route ?? builtIn?.route ?? '')
  const [needsPackages, setNeedsPackages] = useState(
    existing?.needsPackages ??
      builtIn?.needsPackages ??
      AGENT_TYPES[editing.kind === 'built-in' ? editing.key : base]
        .needsPackages
  )
  const custom = editing.kind !== 'built-in'
  const next = withTypeChange(value, editing, {
    instructions,
    route,
    needsPackages,
    ...(custom
      ? {
          custom: {
            key: key.trim().toLowerCase(),
            name: name.trim(),
            base,
            ...(AGENT_TYPES[base].commits && !commits
              ? { commits: false }
              : {}),
            ...(edits !== AGENT_TYPES[base].edits ? { edits } : {}),
          },
        }
      : {}),
  })
  const check = agentTypesPreferenceSchema.safeParse(next)
  const problem = check.success ? null : check.error.issues[0]?.message
  const title =
    editing.kind === 'built-in'
      ? AGENT_TYPES[editing.key].name
      : editing.kind === 'custom'
        ? (existing?.name ?? editing.key)
        : 'New agent type'
  const isCurrentScope = resolved?.source === scope.type
  const expectedRevision =
    isCurrentScope && resolved?.revision ? String(resolved.revision) : '0'

  return (
    <form
      action={`/api/preferences/${encodeURIComponent(AGENT_TYPES_KEY)}`}
      method="post"
      className="flex flex-col gap-5 p-6"
    >
      <SheetHeader className="p-0 pr-8">
        <SheetTitle>{title}</SheetTitle>
      </SheetHeader>
      <input type="hidden" name="scopeType" value={scope.type} />
      <input type="hidden" name="scopeId" value={scope.id} />
      {scope.projectId ? (
        <input type="hidden" name="projectId" value={scope.projectId} />
      ) : null}
      <input type="hidden" name="expectedRevision" value={expectedRevision} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <input type="hidden" name="action" value="set" />
      <input type="hidden" name="value" value={JSON.stringify(next)} />

      {custom ? (
        <>
          <FormRow htmlFor={`${id}-key`} label="Key" required>
            <Input
              id={`${id}-key`}
              value={key}
              disabled={editing.kind === 'custom'}
              onChange={(event) => setKey(event.target.value)}
              placeholder="security-reviewer"
            />
          </FormRow>
          <FormRow htmlFor={`${id}-name`} label="Name" required>
            <Input
              id={`${id}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormRow>
          <FormRow htmlFor={`${id}-base`} label="Based on">
            <NativeSelect
              id={`${id}-base`}
              value={base}
              onChange={(event) => {
                const chosen = event.target.value as AgentTypeKey
                setBase(chosen)
                setEdits(AGENT_TYPES[chosen].edits)
                setCommits(AGENT_TYPES[chosen].commits)
                setNeedsPackages(AGENT_TYPES[chosen].needsPackages)
              }}
            >
              {AGENT_TYPE_KEYS.map((choice) => (
                <option key={choice} value={choice}>
                  {AGENT_TYPES[choice].name}
                </option>
              ))}
            </NativeSelect>
          </FormRow>
          {AGENT_TYPES[base].commits ? (
            <FormRow htmlFor={`${id}-commits`} label="Commit and push">
              <Switch
                id={`${id}-commits`}
                checked={commits}
                onCheckedChange={setCommits}
              />
            </FormRow>
          ) : null}
          <FormRow htmlFor={`${id}-edits`} label="Files">
            <NativeSelect
              id={`${id}-edits`}
              value={edits}
              onChange={(event) =>
                setEdits(event.target.value as AgentTypeEdits)
              }
            >
              {editChoicesFor(base).map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </NativeSelect>
          </FormRow>
        </>
      ) : null}
      <FormRow htmlFor={`${id}-packages`} label="Needs packages">
        <Switch
          id={`${id}-packages`}
          checked={needsPackages}
          onCheckedChange={setNeedsPackages}
        />
      </FormRow>
      <FormRow
        htmlFor={`${id}-route`}
        label="Default route"
        hint="harness:model, or a model id"
      >
        <Input
          id={`${id}-route`}
          value={route}
          onChange={(event) => setRoute(event.target.value)}
        />
      </FormRow>
      <FormRow htmlFor={`${id}-instructions`} label="Extra instructions">
        <Textarea
          id={`${id}-instructions`}
          value={instructions}
          maxLength={2000}
          onChange={(event) => setInstructions(event.target.value)}
        />
      </FormRow>
      {problem ? (
        <p role="alert" className="text-caption text-bad-fg">
          {problem}
        </p>
      ) : null}
      <SheetFooter className="p-0">
        <Button type="submit" size="sm" disabled={Boolean(problem)}>
          Save
        </Button>
      </SheetFooter>
    </form>
  )
}
