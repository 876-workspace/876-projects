'use client'

import type { Blueprint } from '@/features/automation/types'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { workflowsClient } from '@/lib/client'
import { uiTransitionsToServiceInput } from '@/lib/automation-mappers'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsBlueprintEditor } from './blueprint-editor.js'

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
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error ? (
        <ProjectsNotice
          title={`${typeName} blueprint not saved`}
          description={error.message}
        />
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
        <ProjectsButton type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save blueprint'}
        </ProjectsButton>
      </div>
    </form>
  )
}
