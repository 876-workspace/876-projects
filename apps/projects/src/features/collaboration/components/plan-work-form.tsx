'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { DocumentLink, Plan, PlanWorkInput } from '@876/projects/contracts'
import { Button } from '@876/ui/button'
import { Input } from '@876/ui/input'
import { Textarea } from '@876/ui/textarea'
import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { plansClient } from '@/lib/client/plans'

type WorkAction =
  | 'link-issue'
  | 'link-phase'
  | 'create-issues'
  | 'create-phase'
  | 'implementation-plan'

const LINK_RELATION = 'plans' as const

function dedupeLinks(links: DocumentLink[]): DocumentLink[] {
  const seen = new Set<string>()
  return links.filter((link) => {
    const key = JSON.stringify([link.targetType, link.targetId, link.relation])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function PlanWorkForm({
  projectId,
  initialPlan,
  issues,
  phases,
}: {
  projectId: string
  initialPlan: Plan
  issues: { id: string; label: string }[]
  phases: { id: string; label: string }[]
}) {
  const router = useRouter()
  const [plan, setPlan] = useState(initialPlan)
  const [action, setAction] = useState<WorkAction>('link-issue')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    let result
    if (action === 'link-issue' || action === 'link-phase') {
      const targetType = action === 'link-issue' ? 'issue' : 'phase'
      // Preserve every other association exactly once; an already-linked
      // target/relation collapses to one entry so the strict link schema
      // never sees a duplicate.
      const next = dedupeLinks([
        ...plan.associations.map(({ targetType, targetId, relation }) => ({
          targetType,
          targetId,
          relation,
        })),
        {
          targetType,
          targetId: String(data.get('targetId')),
          relation: LINK_RELATION,
        },
      ])
      result = await plansClient.linksUpdate(projectId, plan.id, next)
    } else {
      let input: PlanWorkInput
      if (action === 'create-issues')
        input = {
          action,
          titles: String(data.get('titles'))
            .split('\n')
            .map((title) => title.trim())
            .filter(Boolean),
        }
      else if (action === 'create-phase')
        input = {
          action,
          name: String(data.get('name')),
          key: String(data.get('key')),
        }
      else
        input = {
          action: 'implementation-plan',
          issueId: String(data.get('targetId')),
        }
      result = await plansClient.createWork(projectId, plan.id, input)
    }
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/plan-work-failed',
          message: 'Work could not be linked.',
        }
      )
      return
    }
    setPlan(result.data)
    router.push(
      `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(plan.id)}`
    )
    router.refresh()
  }
  const options = action === 'link-phase' ? phases : issues
  return (
    <form onSubmit={submit} className="max-w-2xl space-y-5">
      {error ? <AppError error={error} variant="banner" /> : null}
      <div>
        <label htmlFor="work-action">Action</label>
        <select
          id="work-action"
          value={action}
          onChange={(event) => setAction(event.target.value as WorkAction)}
          className="bg-background block w-full rounded border p-2"
        >
          <option value="link-issue">Link existing Issue</option>
          <option value="create-issues">Create Issue(s)</option>
          <option value="link-phase">Link existing Phase</option>
          <option value="create-phase">Create Project Phase</option>
          {plan.kind !== 'implementation' ? (
            <option value="implementation-plan">
              Create or replace canonical Issue implementation plan
            </option>
          ) : null}
        </select>
      </div>
      {action === 'create-issues' ? (
        <div>
          <label htmlFor="work-titles">
            Issue titles · one per line, up to 20
          </label>
          <Textarea id="work-titles" name="titles" required rows={6} />
        </div>
      ) : action === 'create-phase' ? (
        <>
          <p className="text-muted-foreground text-sm">
            Create a Phase for a meaningful outcome spanning several Issues.
          </p>
          <div>
            <label htmlFor="phase-name">Outcome</label>
            <Input id="phase-name" name="name" required maxLength={100} />
          </div>
          <div>
            <label htmlFor="phase-key">Phase key</label>
            <Input
              id="phase-key"
              name="key"
              required
              pattern="[a-z][a-z0-9]*(-[a-z0-9]+)*"
              placeholder="rich-planning-v1"
            />
          </div>
        </>
      ) : (
        <div>
          <label htmlFor="work-target">
            {action === 'link-phase' ? 'Project Phase' : 'Issue'}
          </label>
          <select
            id="work-target"
            name="targetId"
            required
            className="bg-background block w-full rounded border p-2"
          >
            <option value="">Choose…</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {action === 'implementation-plan' ? (
        <p className="text-muted-foreground text-sm">
          This creates a new canonical revision from this Plan. Existing Run
          pins keep their exact revision.
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save work'}
      </Button>
    </form>
  )
}
