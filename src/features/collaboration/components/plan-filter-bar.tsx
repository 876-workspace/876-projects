'use client'

import { planKindSchema } from '@876/projects/contracts'
import { planKindLabel } from '../mappers.js'
import {
  UrlFilterMenu,
  UrlSearchControl,
} from '@/components/patterns/list-filter-menu'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { ViewHeading } from '@/design-system/data/view-heading'
import type { ViewPreference } from '@/lib/personalization/views'

import { PLAN_STATUS_VIEWS } from '../plan-status-views'

export function PlanFilterBar({
  base,
  status,
  kind,
  query,
  preference,
}: {
  base: string
  status: string
  kind?: string
  query?: string
  preference?: ViewPreference
}) {
  return (
    <ResourceToolbar
      titleView={
        <ViewHeading
          titleDropdown
          label="Plans"
          basePath={base}
          resource="plans.status"
          value={status}
          views={PLAN_STATUS_VIEWS}
          initialPreference={preference}
        />
      }
      controls={
        <UrlFilterMenu
          basePath={base}
          values={{ kind }}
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
          ]}
        >
          <UrlSearchControl
            basePath={base}
            key={query}
            initialValue={query}
            placeholder="Search plans"
          />
        </UrlFilterMenu>
      }
    />
  )
}
