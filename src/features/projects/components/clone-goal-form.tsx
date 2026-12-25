'use client'

import type { GoalDetail } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { goalsClient } from '@/lib/client'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

function keyFromName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function CloneGoalForm({ goal }: { goal: GoalDetail }) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [name, setName] = useState(`${goal.name} copy`)
  const [key, setKey] = useState(`${goal.key}-copy`)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const resolvedKey = keyFromName(key || name)
    if (!name.trim() || !resolvedKey || pending) return

    setPending(true)
    setError(null)
    const result = await goalsClient.clone(goal.id, {
      key: resolvedKey,
      name: name.trim(),
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/goal-clone-failed',
          message: 'The goal could not be cloned.',
        }
      )
      return
    }

    unsaved.markClean()
    router.push(`/goals/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="max-w-2xl space-y-5"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Goal not cloned">
          {error.message}
        </Callout>
      ) : null}
      <div className="border-line border-y py-3">
        <p className="text-fg text-small font-medium">Clone configuration</p>
        <p className="text-fg-muted text-small mt-1">
          Summary, description, owner, dates, order and Goal custom-field values
          are copied. Work items, comments and activity are not copied. The new
          goal starts open.
        </p>
      </div>
      <FormRow label="Name" htmlFor="goal-clone-name" required>
        <Input
          id="goal-clone-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
      </FormRow>
      <FormRow label="Key" htmlFor="goal-clone-key" required>
        <Input
          id="goal-clone-key"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={keyFromName(name)}
        />
      </FormRow>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => unsaved.requestLeave(() => router.back())}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          loading={pending}
          disabled={!name.trim() || !keyFromName(key || name)}
        >
          Clone goal
        </Button>
      </div>
    </form>
  )
}
