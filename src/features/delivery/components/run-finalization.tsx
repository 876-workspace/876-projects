'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import type { CompleteRunInput } from '@876/projects/contracts'

export function RunFinalization({
  runId,
  tasks = [],
}: {
  runId: string
  tasks?: { id: string; title: string }[]
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resumePrompt, setResumePrompt] = useState<string | null>(null)
  async function resume() {
    setBusy(true)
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
      else router.refresh()
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="border-line rounded-lg border p-4">
      <summary className="cursor-pointer text-sm">Resolve this attempt</summary>
      <p className="text-fg-muted mt-3 text-sm">
        Resume this Run in your agent to continue the work. Finalize only from
        verified evidence; unfinished work remains on the Issue.
      </p>
      <ProjectsButton disabled={busy} variant="secondary" onClick={resume}>
        Resume
      </ProjectsButton>
      {resumePrompt ? (
        <p className="mt-3 text-sm">
          Paste into your agent:{' '}
          <span className="select-all">{resumePrompt}</span>
        </p>
      ) : null}
      <form action={finalize} className="mt-3 grid gap-3">
        <label>
          Outcome
          <select
            name="result"
            className="bg-surface border-line block rounded border p-2"
          >
            <option value="completed">Finalize</option>
            <option value="partial">Finalize with gaps</option>
            <option value="interrupted">Close as interrupted</option>
            <option value="blocked">Blocked</option>
            <option value="failed">Failed</option>
            <option value="canceled">Canceled</option>
          </select>
        </label>
        <label>
          Evidence and remaining work
          <textarea
            name="summary"
            required
            maxLength={5000}
            className="bg-surface border-line block w-full rounded border p-2"
          />
        </label>
        {tasks.length > 0 && (
          <fieldset>
            <legend>Mark independently verified Tasks complete</legend>
            {tasks.map((task) => (
              <label key={task.id} className="flex items-center gap-2">
                <input type="checkbox" name="completedTask" value={task.id} />
                {task.title}
              </label>
            ))}
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        <ProjectsButton type="submit" disabled={busy}>
          {busy ? 'Finalizing…' : 'Record outcome'}
        </ProjectsButton>
      </form>
    </details>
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
    <div className="border-line rounded-lg border p-4">
      <p className="mb-3 text-sm">{message}</p>
      <ProjectsButton disabled={busy} onClick={retry}>
        Retry Issue completion
      </ProjectsButton>
    </div>
  )
}
