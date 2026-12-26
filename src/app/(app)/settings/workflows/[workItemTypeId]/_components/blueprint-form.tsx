'use client'

import type { Blueprint } from '@/features/automation/types'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { workflowsClient } from '@/lib/client'
import { uiTransitionsToServiceInput } from '@/lib/automation-mappers'

import { ProjectsBlueprintEditor } from './blueprint-editor.js'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

export type BlueprintStateOption = { key: string; label: string }

type Props = {
  workItemTypeId: string
  typeName: string
  initial: Blueprint
  availableStates: readonly BlueprintStateOption[]
  availableFieldKeys: readonly string[]
  permissionOptions: readonly string[]
}

export function BlueprintForm({
  workItemTypeId,
  typeName,
  initial,
  availableStates,
  availableFieldKeys,
  permissionOptions,
}: Props) {
  const router = useRouter()
  const unsaved = useUnsavedChanges()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [saved, setSaved] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const raw = new FormData(form).get('transitions')
    let transitions: Blueprint['transitions'] = []
    try {
      const parsed: unknown = JSON.parse(String(raw ?? '[]'))
      if (Array.isArray(parsed))
        transitions = parsed as Blueprint['transitions']
    } catch {
      setError({
        code: 'projects/invalid-blueprint',
        message: 'The blueprint could not be read. Try again.',
      })
      return
    }

    setPending(true)
    setError(null)
    setSaved(false)
    const result = await workflowsClient.putBlueprint(
      workItemTypeId,
      uiTransitionsToServiceInput(transitions)
    )
    setPending(false)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/blueprint-save-failed',
        message: result.error?.message ?? 'The blueprint could not be saved.',
      })
      return
    }
    setSaved(true)
    unsaved.markClean()
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label={`${typeName} blueprint not saved`}
        >
          {error.message}
        </Callout>
      ) : null}
      {saved ? (
        <p role="status" className="text-good text-small font-medium">
          Blueprint saved.
        </p>
      ) : null}
      <ProjectsBlueprintEditor
        initial={initial}
        availableStates={availableStates}
        availableFieldKeys={availableFieldKeys}
        permissionOptions={permissionOptions}
      />
      <div className="flex items-center gap-2">
        <Button type="submit" loading={pending}>
          Save blueprint
        </Button>
      </div>
    </form>
  )
}
