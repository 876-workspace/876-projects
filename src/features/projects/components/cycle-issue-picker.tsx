'use client'

import type { Issue } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { cyclesClient } from '@/lib/client/cycles'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { NativeSelect } from '@/design-system/forms/native-select'
import { ActionButton } from '@/design-system/primitives/action-button'

export function CycleIssuePicker({
  cycleId,
  unassignedIssues,
  onError,
}: {
  cycleId: string
  unassignedIssues: readonly Issue[]
  onError: (error: { code: string; message: string }) => void
}) {
  const router = useRouter()
  const [selected, setSelected] = useState('')
  const [pending, setPending] = useState(false)

  async function addSelected() {
    if (!selected || pending) return
    setPending(true)
    const result = await cyclesClient.assignIssues(cycleId, [selected])
    setPending(false)
    if (result.error) {
      onError(result.error)
      return
    }
    setSelected('')
    router.refresh()
  }

  return (
    <section aria-label="Add work items">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Add work items
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            <NativeSelect
              aria-label="Unassigned work items"
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              className="max-w-md flex-1"
            >
              <option value="">Select a work item</option>
              {unassignedIssues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  {issue.identifier} · {issue.title}
                </option>
              ))}
            </NativeSelect>
            <ActionButton
              onClick={addSelected}
              busy={pending}
              disabled={!selected}
            >
              Add
            </ActionButton>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
