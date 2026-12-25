'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'
import type { CompleteRunInput } from '@876/projects/contracts'
import { Callout } from '@/design-system/data/callout'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/design-system/overlays/dialog'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export function RunFinalization({
  runId,
  tasks = [],
}: {
  runId: string
  tasks?: { id: string; title: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resumePrompt, setResumePrompt] = useState<string | null>(null)

  async function resume() {
    setBusy(true)
    setError(null)
    try {
      const result = await client.delivery.resumeRun(runId)
      if (result.error) setError(result.error.message)
      else
        setResumePrompt(
          `Resume Issue ${result.data.issueId}, Run ${result.data.runId}. Restore its Plan and semantic Tasks. Bind the actual native session and admit one root Execution on this unfinished Run; preserve prior Execution history.`
        )
    } finally {
      setBusy(false)
    }
  }

  async function finalize(form: FormData) {
    setBusy(true)
    setError(null)
    const result = String(form.get('result')) as CompleteRunInput['result']
    try {
      const response = await client.delivery.finalizeRun(runId, {
        result,
        completionSummary: String(form.get('summary') ?? '').trim(),
        taskResolutions: form
          .getAll('completedTask')
          .map((taskId) => ({ taskId: String(taskId), status: 'completed' })),
      })
      if (response.error) setError(response.error.message)
      else {
        setOpen(false)
        router.refresh()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="default" size="sm" />}>
        Resolve
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Resolve this run</DialogTitle>
          <DialogDescription>
            Resume in your agent to continue, or record the outcome from
            verified evidence. Unfinished work stays on the Issue.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-small text-fg-muted">
              Generate a resume prompt for your agent
            </span>
            <ActionButton
              type="button"
              busy={busy}
              variant="secondary"
              size="sm"
              onClick={resume}
            >
              Resume
            </ActionButton>
          </div>
          {resumePrompt ? (
            <p className="bg-panel border-line rounded-control text-caption text-fg-body border p-3 select-all">
              {resumePrompt}
            </p>
          ) : null}
        </div>

        <GuardedForm action={finalize} className="grid gap-4">
          <label className="text-small text-fg flex flex-col gap-1.5 font-medium">
            Outcome
            <NativeSelect name="result" className="w-full">
              <NativeSelectOption value="completed">
                Finalize
              </NativeSelectOption>
              <NativeSelectOption value="partial">
                Finalize with gaps
              </NativeSelectOption>
              <NativeSelectOption value="interrupted">
                Close as interrupted
              </NativeSelectOption>
              <NativeSelectOption value="blocked">Blocked</NativeSelectOption>
              <NativeSelectOption value="failed">Failed</NativeSelectOption>
              <NativeSelectOption value="canceled">Canceled</NativeSelectOption>
            </NativeSelect>
          </label>
          <label className="text-small text-fg flex flex-col gap-1.5 font-medium">
            Evidence and remaining work
            <Textarea name="summary" required maxLength={5000} rows={3} />
          </label>
          {tasks.length > 0 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-small text-fg mb-1 font-medium">
                Mark independently verified Tasks complete
              </legend>
              {tasks.map((task) => (
                <label
                  key={task.id}
                  className="text-small text-fg-body flex items-center gap-2"
                >
                  <input type="checkbox" name="completedTask" value={task.id} />
                  <span>{task.title}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          {error ? (
            <Callout tone="negative" role="alert" label="Could not finalize">
              {error}
            </Callout>
          ) : null}
          <DialogFooter showCloseButton>
            <Button type="submit" loading={busy}>
              Record outcome
            </Button>
          </DialogFooter>
        </GuardedForm>
      </DialogContent>
    </Dialog>
  )
}

export function RetryIssueLifecycle({
  runId,
  reason,
}: {
  runId: string
  reason: string | null
}) {
  const router = useRouter()
  const [message, setMessage] = useState(reason)
  const [busy, setBusy] = useState(false)

  async function retry() {
    setBusy(true)
    try {
      const result = await client.delivery.retryIssueLifecycle(runId)
      if (result.error) setMessage(result.error.message)
      else {
        setMessage('Issue completion recorded.')
        router.refresh()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        loading={busy}
        title={message ?? undefined}
        onClick={retry}
      >
        Retry Issue completion
      </Button>
    </div>
  )
}
