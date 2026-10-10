'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Plan } from '@876/projects/contracts'
import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { plansClient } from '@/lib/client/plans'

export function PlanActions({
  projectId,
  plan,
}: {
  projectId: string
  plan: Plan
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)
  async function setStatus(
    status: 'draft' | 'active' | 'completed' | 'superseded'
  ) {
    setPending(true)
    const result = await plansClient.update(projectId, plan.id, { status })
    setPending(false)
    if (result.error) setError(result.error)
    else router.refresh()
  }
  return (
    <div className="space-y-3">
      {error ? <AppError error={error} variant="banner" /> : null}
      {plan.kind !== 'implementation' ? (
        <>
          <Link
            className="underline"
            href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(plan.id)}/edit`}
          >
            Edit plan
          </Link>
          <div>
            <label htmlFor="plan-status" className="sr-only">
              Plan status
            </label>
            <select
              id="plan-status"
              value={plan.status}
              disabled={pending}
              onChange={(event) => {
                const status = event.target.value
                if (
                  status === 'draft' ||
                  status === 'active' ||
                  status === 'completed' ||
                  status === 'superseded'
                )
                  void setStatus(status)
              }}
              className="bg-background w-full rounded border p-2"
            >
              {['draft', 'active', 'completed', 'superseded'].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : null}
      <Link
        href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(plan.id)}/work`}
        className="block underline"
      >
        Create or link work
      </Link>
    </div>
  )
}
