'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  EXTERNAL_WORKER_LABELS,
  externalWorkerHarnessSchema,
  recordExternalExecutionSchema,
  type ExternalWorkerHarness,
} from '@876/projects/contracts'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function RecordExternalWork({
  runId,
  issueId,
}: {
  runId: string
  issueId: string | null
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [harness, setHarness] = useState<ExternalWorkerHarness>('codex-cloud')

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const briefId = String(form.get('briefId') ?? '').trim()
    const desiredIssue = String(form.get('issueId') ?? '').trim()
    const parsed = recordExternalExecutionSchema.safeParse({
      harness,
      model: form.get('model'),
      pullRequestUrl: form.get('pullRequestUrl'),
      ...(briefId ? { briefId } : {}),
      ...(desiredIssue ? { issueId: desiredIssue } : {}),
      reportMarkdown: form.get('reportMarkdown'),
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter valid work details.')
      return
    }
    setPending(true)
    setError(null)
    try {
      const response = await fetch(
        `/api/delivery/runs/${encodeURIComponent(runId)}/external-executions`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(parsed.data),
        }
      )
      const result = await response.json()
      if (!response.ok || typeof result.data?.id !== 'string') {
        setError(
          typeof result.error === 'string'
            ? result.error
            : 'The outside work could not be recorded.'
        )
        return
      }
      setOpen(false)
      unsaved.markClean()
      router.push(`/runs/executions/${encodeURIComponent(result.data.id)}`)
      router.refresh()
    } catch {
      setError(
        'Could not confirm the save. Retrying with the same pull request is safe.'
      )
    } finally {
      setPending(false)
    }
  }

  if (!open)
    return (
      <div>
        <Button variant="secondary" type="button" onClick={() => setOpen(true)}>
          Record outside work
        </Button>
      </div>
    )
  return (
    <form
      {...unsaved.formProps}
      aria-label="Record outside work"
      onSubmit={record}
      className="flex flex-col gap-3"
    >
      {unsaved.prompt}
      <p className="text-fg-muted text-caption">
        Attach the agent’s report and pull request for review. This does not
        launch an agent or verify its work.
      </p>
      {error ? (
        <p role="alert" className="text-bad">
          {error}
        </p>
      ) : null}
      <label className="flex flex-col gap-1">
        Agent
        <NativeSelect
          value={harness}
          onChange={(event) => {
            const result = externalWorkerHarnessSchema.safeParse(
              event.target.value
            )
            if (result.success) setHarness(result.data)
          }}
        >
          {externalWorkerHarnessSchema.options.map((key) => (
            <option key={key} value={key}>
              {EXTERNAL_WORKER_LABELS[key]}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="flex flex-col gap-1">
        Model <Input name="model" required maxLength={120} />
      </label>
      <label className="flex flex-col gap-1">
        Pull request{' '}
        <Input
          name="pullRequestUrl"
          type="url"
          required
          placeholder="https://github.com/owner/repo/pull/123"
        />
      </label>
      <label className="flex flex-col gap-1">
        Issue <Input name="issueId" defaultValue={issueId ?? ''} />
      </label>
      <label className="flex flex-col gap-1">
        Brief ID (optional) <Input name="briefId" />
      </label>
      <label className="flex flex-col gap-1">
        Report (Markdown){' '}
        <Textarea name="reportMarkdown" rows={6} required maxLength={40000} />
      </label>
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>
          Record work
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            setOpen(false)
            setError(null)
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
