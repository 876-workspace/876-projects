'use client'

import { useState } from 'react'
import type { EngagementListRow } from '@876/projects/contracts'

import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PlusIcon } from '@/components/ui/icons'
import { engagementDetailHref } from '@/features/customers/data/hrefs'
import { addEngagement } from '@/features/customers/data/list-actions'
import {
  BILLING_BASES,
  ENGAGEMENT_PROJECT_ROLES,
  formatBillingBasis,
  formatEngagementProjectRole,
  INITIAL_ENGAGEMENT_STATUSES,
} from '@/features/customers/customers/constants'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import { personLabel } from '@/lib/people/display'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  CustomerCell,
  customerGroupLabel,
  fieldOptions,
} from './customer-cells'
import { FormDialog } from './form-dialog'
import {
  ChoiceField,
  LongTextField,
  RecordField,
  TextField,
} from './form-inputs'
import {
  choiceLabel,
  DateCell,
  NONE,
  PersonCell,
  RecordName,
  StatusCell,
} from './list-cells'
import { useListContext } from './list-context'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const RESOURCE = 'projects.engagements'
const ADD = 'engagements.add'

const TONES: Readonly<Record<EngagementListRow['status'], StatusTone>> = {
  inquiry: 'neutral',
  discovery: 'neutral',
  proposed: 'info',
  agreed: 'info',
  active: 'positive',
  delivered: 'positive',
  aftercare: 'positive',
  on_hold: 'warning',
  closed: 'neutral',
  cancelled: 'neutral',
}
const date = (value: number | null) => <DateCell value={value} />
const DATE_CELL = 'text-fg-muted tabular-nums'

const definition: ListDefinition<EngagementListRow> = {
  copy: {
    section: 'Engagements',
    noun: 'engagements',
    empty: {
      title: 'No engagements yet',
      description: 'An engagement is a piece of work agreed with a customer.',
    },
    noResults: { title: 'No engagements match' },
    error: { title: 'Engagements could not be loaded' },
  },
  searchPlaceholder: 'Search engagements…',
  href: ({ id }) => engagementDetailHref(id),
  columns: (context) => ({
    engagement: {
      cell: ({ id, key, name }) => (
        <RecordName name={name} href={engagementDetailHref(id)} detail={key} />
      ),
    },
    customer: {
      cell: ({ billingCustomerId, customerName }) => (
        <CustomerCell id={billingCustomerId} name={customerName} />
      ),
    },
    type: {
      cell: ({ type }) => choiceLabel(RESOURCE, 'type', type),
      cellClassName: 'text-fg-muted',
    },
    status: {
      cell: ({ status }) => (
        <StatusCell
          label={choiceLabel(RESOURCE, 'status', status)}
          tone={TONES[status]}
        />
      ),
    },
    owner: {
      cell: ({ ownerUserId }) => <PersonCell id={ownerUserId} {...context} />,
    },
    projects: {
      cell: ({ projects }) =>
        projects.length > 0 ? (
          <span className="block truncate">
            {projects.map(({ name }) => name).join(', ')}
          </span>
        ) : (
          NONE
        ),
    },
    targetEnd: {
      cell: ({ targetEndAt }) => date(targetEndAt),
      cellClassName: DATE_CELL,
    },
    warranty: {
      cell: ({ warrantyEndsAt }) => date(warrantyEndsAt),
      cellClassName: DATE_CELL,
    },
    starts: {
      cell: ({ startsAt }) => date(startsAt),
      cellClassName: DATE_CELL,
    },
    created: {
      cell: ({ createdAt }) => date(createdAt),
      cellClassName: DATE_CELL,
    },
    updated: {
      cell: ({ updatedAt }) => date(updatedAt),
      cellClassName: DATE_CELL,
    },
  }),
  phoneRow: () => ({
    label: ({ name }) => `Open ${name}`,
    primary: ({ name }) => name,
    secondary: ({ key, status, customerName }) => [
      key,
      choiceLabel(RESOURCE, 'status', status),
      customerName,
    ],
    meta: ({ targetEndAt }) =>
      targetEndAt === null ? null : formatDate(targetEndAt),
  }),
  groupValue: (engagement, field) => {
    switch (field) {
      case 'status':
        return engagement.status
      case 'type':
        return engagement.type
      case 'customer':
        return engagement.billingCustomerId
      default:
        return field === 'owner' ? engagement.ownerUserId : null
    }
  },
  groupLabel: customerGroupLabel,
}

const ACTIONS: PageAction[] = [
  {
    id: ADD,
    kind: 'command',
    command: ADD,
    label: 'New engagement',
    icon: <PlusIcon aria-hidden="true" />,
    placement: 'primary',
  },
]

/** Work agreed with customers, from the first inquiry to its close. */
export function EngagementsList({
  served,
  userId,
  canEdit,
}: {
  served: ServedRows<ListPage<EngagementListRow>>
  userId: string
  canEdit: boolean
}) {
  const { people } = useListContext()
  const [adding, setAdding] = useState(false)
  const add = () => setAdding(true)
  useActionCommands({ [ADD]: add })
  return (
    <>
      <ListSection
        definition={definition}
        served={served}
        actions={canEdit ? ACTIONS : undefined}
        emptyAction={
          canEdit ? { label: 'New engagement', onSelect: add } : undefined
        }
      />
      {adding ? (
        <FormDialog
          title="New engagement"
          submitLabel="Create"
          onClose={() => setAdding(false)}
          onSubmit={addEngagement}
        >
          <TextField name="name" label="Name" required autoFocus />
          <RecordField
            name="billingCustomerId"
            label="Customer"
            record="customer"
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <ChoiceField
              name="type"
              label="Type"
              options={fieldOptions(RESOURCE, 'type')}
            />
            <ChoiceField
              name="status"
              label="Status"
              options={fieldOptions(
                RESOURCE,
                'status',
                INITIAL_ENGAGEMENT_STATUSES
              )}
            />
            <RecordField
              name="ownerUserId"
              label="Owner"
              record="person"
              required
              defaultValue={{
                value: userId,
                label: personLabel(people, userId, 'You'),
              }}
            />
            <TextField name="primaryContactId" label="Billing contact ID" />
            <RecordField name="projectId" label="Project" record="project" />
            <ChoiceField
              name="projectRole"
              label="What the project is to it"
              options={ENGAGEMENT_PROJECT_ROLES.map((value) => ({
                value,
                label: formatEngagementProjectRole(value),
              }))}
            />
            <ChoiceField
              name="billingBasis"
              label="Billed by"
              options={[
                { value: '', label: 'Not decided' },
                ...BILLING_BASES.map((value) => ({
                  value,
                  label: formatBillingBasis(value),
                })),
              ]}
            />
            <TextField
              name="currency"
              label="Currency"
              maxLength={3}
              placeholder="USD"
            />
            <TextField name="startsAt" label="Starts" type="date" />
            <TextField name="targetEndAt" label="Target end" type="date" />
            <TextField
              name="warrantyEndsAt"
              label="Warranty ends"
              type="date"
            />
          </div>
          <LongTextField name="coverageNotes" label="What it covers" />
        </FormDialog>
      ) : null}
    </>
  )
}
