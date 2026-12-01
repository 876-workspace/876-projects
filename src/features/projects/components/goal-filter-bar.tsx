'use client'

import type { ChangeEvent } from 'react'
import type { Project } from '@876/projects/contracts'
import {
  GOAL_FILTER_OPTIONS,
  type GoalFilterStatus,
} from '@/features/projects/goal-filters'
import { Card, CardContent } from '@/design-system/data/card'
import { NativeSelect } from '@/design-system/forms/native-select'
import { SegmentedLinks } from '@/components/patterns/segmented-links'
import { buttonVariants } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'
import Link from 'next/link'

function submitOnChange(event: ChangeEvent<HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit()
}

function statusHref(
  project: string | undefined,
  status: GoalFilterStatus
): string {
  const params = new URLSearchParams()
  if (project) params.set('project', project)
  if (status !== 'active') params.set('status', status)
  const query = params.toString()
  return query ? `/goals?${query}` : '/goals'
}

export function GoalFilterBar({
  projects,
  project,
  status,
}: {
  projects: readonly Project[]
  project?: string
  status: GoalFilterStatus
}) {
  const filtered = Boolean(
    project || (status && status !== 'all' && status !== 'active')
  )

  return (
    <Card>
      <CardContent>
        <div className="flex flex-wrap items-center gap-3">
          <form action="/goals" className="flex min-w-0 items-center">
            <label className="sr-only" htmlFor="goal-project-filter">
              Project
            </label>
            <NativeSelect
              id="goal-project-filter"
              name="project"
              defaultValue={project}
              onChange={submitOnChange}
              className="w-44"
              aria-label="Project"
            >
              <option value="">All projects</option>
              {projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </NativeSelect>
            <input type="hidden" name="status" value={status} />
          </form>
          <SegmentedLinks
            options={GOAL_FILTER_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
              href: statusHref(project, option.value),
            }))}
            value={status}
            ariaLabel="Filter by goal status"
          />
          {filtered ? (
            <Link
              href={'/goals'}
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                'ms-auto'
              )}
            >
              Reset
            </Link>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
