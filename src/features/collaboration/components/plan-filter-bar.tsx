'use client'

import { planKindSchema } from '@876/projects/contracts'
import { planKindLabel } from '../mappers.js'
import {
  UrlFilterMenu,
  UrlSearchControl,
} from '@/components/patterns/list-filter-menu'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading, type ViewHeadingSection } from '@/design-system/data/view-heading'
import type { ViewPreference } from '@/lib/personalization/views'

import { PlanSavedViewActions } from './plan-saved-view-actions'
import type { ProjectPlanView } from '../plan-saved-views'
import type { SavedPlanViewFilter } from '@876/projects/contracts'
import { PLAN_STATUS_VIEWS } from '../plan-status-views'

export function PlanFilterBar({
  base,
  status,
  kind,
  query,
  preference,
  resource = 'plans.status',
  projectId,
  selectedView,
  sections,
  snapshot,
  goals = [],
}: {
  base: string
  status: string
  kind?: string
  query?: string
  preference?: ViewPreference
  resource?: string
  projectId?: string
  selectedView?: ProjectPlanView
  sections?: readonly ViewHeadingSection[]
  snapshot?: SavedPlanViewFilter
  goals?: readonly { id: string; name: string }[]
}) {
  return (
    <PageHeader.Root>
      <PageHeader.Title>
        
        <ViewHeading
          titleDropdown
          label="Plans"
          basePath={base}
          resource={resource}
          value={selectedView?.id ?? status}
          sections={sections}
          views={PLAN_STATUS_VIEWS}
          initialPreference={preference}
        />
      
      </PageHeader.Title>
      <PageHeader.Controls>
        {
        <div className="flex flex-wrap items-center gap-2">
        {projectId && snapshot ? <PlanSavedViewActions projectId={projectId} base={base} snapshot={snapshot} view={selectedView} /> : null}
        <UrlFilterMenu
          basePath={base}
          values={{ kind, goalId: snapshot?.goalId }}
          retainEmptyOverrides={Boolean(selectedView)}
          fields={[
            {
              kind: 'select',
              paramKey: 'kind',
              defaultValue: '',
              label: 'Kind',
              options: [
                { value: '', label: 'All kinds' },
                ...planKindSchema.options.map((value) => ({
                  value,
                  label: planKindLabel(value),
                })),
              ],
            },
            ...(goals.length || snapshot?.goalId ? [{
              kind: 'select' as const,
              paramKey: 'goalId',
              defaultValue: '',
              label: 'Goal',
              options: [
                { value: '', label: 'Any goal' },
                ...goals.map((goal) => ({ value: goal.id, label: goal.name })),
                ...(snapshot?.goalId && !goals.some((goal) => goal.id === snapshot.goalId)
                  ? [{ value: snapshot.goalId, label: 'Selected goal unavailable' }] : []),
              ],
            }] : []),
          ]}
        >
          <UrlSearchControl
            basePath={base}
            key={query}
            initialValue={query}
            retainEmptyOverride={Boolean(selectedView)}
            placeholder="Search plans"
          />
        </UrlFilterMenu>
        </div>
      }
      </PageHeader.Controls>
    </PageHeader.Root>
  )
}
