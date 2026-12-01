'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Plan } from '@876/projects/contracts'
import { plansClient } from '@/lib/client/plans'
import { Callout } from '@/design-system/data/callout'
import { NativeSelect } from '@/design-system/forms/native-select'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export function PlanActions({
  projectId,
  plan,
}: {
  projectId: string
  plan: Plan
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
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
    <div className="text-small flex flex-col gap-3">
      {error ? (
        <Callout tone="negative" role="alert" label="The plan was not updated">
          {error.message}
        </Callout>
      ) : null}
      {plan.kind !== 'implementation' ? (
        <>
          <Link
            className={linkClass}
            href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(plan.id)}/edit`}
          >
            Edit plan
          </Link>
          <div>
            <label htmlFor="plan-status" className="sr-only">
              Plan status
            </label>
            <NativeSelect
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
              className="w-full"
            >
              {['draft', 'active', 'completed', 'superseded'].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </NativeSelect>
          </div>
        </>
      ) : null}
      <Link
        href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(plan.id)}/work`}
        className={`${linkClass} block`}
      >
        Create or link work
      </Link>
    </div>
  )
}
