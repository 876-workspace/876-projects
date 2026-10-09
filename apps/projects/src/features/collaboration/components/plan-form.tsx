'use client'

import { planKindSchema, type Plan } from '@876/projects/contracts'
import { Button } from '@876/ui/button'
import { Input } from '@876/ui/input'
import { Textarea } from '@876/ui/textarea'
import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { plansClient } from '@/lib/client/plans'

export function PlanForm({
  projectId,
  plan,
}: {
  projectId: string
  plan?: Plan
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    const input = {
      title: String(data.get('title')),
      body: String(data.get('body')),
      summary: String(data.get('summary')) || null,
      kind: planKindSchema.exclude(['implementation']).parse(data.get('kind')),
    }
    const result = plan
      ? await plansClient.update(projectId, plan.id, input)
      : await plansClient.create(projectId, input)
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/plan-save-failed',
          message: 'The Plan could not be saved.',
        }
      )
      return
    }
    router.push(
      `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(result.data.id)}`
    )
    router.refresh()
  }
  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-5">
      {error ? <AppError error={error} variant="banner" /> : null}
      <div>
        <label htmlFor="plan-title" className="text-sm font-medium">
          Title
        </label>
        <Input
          id="plan-title"
          name="title"
          defaultValue={plan?.title}
          required
          maxLength={300}
        />
      </div>
      <div>
        <label htmlFor="plan-kind" className="mr-3 text-sm font-medium">
          Plan type
        </label>
        <select
          id="plan-kind"
          name="kind"
          defaultValue={plan?.kind ?? 'exploration'}
          className="bg-background rounded border p-2"
        >
          <option value="exploration">Exploration</option>
          <option value="project">Project</option>
          <option value="phase-plan">Phase Plan</option>
        </select>
      </div>
      <div>
        <label htmlFor="plan-summary" className="text-sm font-medium">
          Summary
        </label>
        <Textarea
          id="plan-summary"
          name="summary"
          defaultValue={plan?.summary ?? ''}
          maxLength={5000}
          rows={2}
        />
      </div>
      <div>
        <label htmlFor="plan-body" className="text-sm font-medium">
          Plan · Markdown
        </label>
        <Textarea
          id="plan-body"
          name="body"
          defaultValue={plan?.page.body}
          required
          maxLength={100000}
          rows={24}
          className="font-mono text-sm"
        />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save plan'}
      </Button>
    </form>
  )
}
