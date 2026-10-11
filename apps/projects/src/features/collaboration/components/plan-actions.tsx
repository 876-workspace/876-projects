'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Plan } from '@876/projects/contracts'
import { plansClient } from '@/lib/client/plans'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
    <div className="flex flex-col gap-3 text-[12.5px]">
      {error ? (
        <ProjectsNotice
          title="The plan was not updated"
          description={error.message}
        />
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
            <ProjectsNativeSelect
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
            </ProjectsNativeSelect>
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
