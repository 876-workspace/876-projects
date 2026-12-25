'use client'

import { useMemo, useState } from 'react'
import type { ClientRequestListRow } from '@876/projects/contracts'

import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { ArrowDownTrayIcon, PlusIcon } from '@/components/ui/icons'
import { formatClientRequestNumber } from '@/features/customers/customers/constants'
import { requestDetailHref } from '@/features/customers/data/hrefs'
import {
  addClientRequest,
  importCrmRequest,
} from '@/features/customers/data/list-actions'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  CustomerCell,
  customerGroupLabel,
  EngagementCell,
  fieldOptions,
} from './customer-cells'
import { FormDialog } from './form-dialog'
import {
  ChoiceField,
  EngagementField,
  LongTextField,
  RecordField,
  TextField,
} from './form-inputs'
import {
  choiceLabel,
  DateCell,
  NONE,
  PersonCell,
  ProjectCell,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const RESOURCE = 'projects.client-requests'
const ADD = 'requests.add'
const IMPORT = 'requests.import'

const decisionLabel = (value: string) =>
  choiceLabel(RESOURCE, 'decision', value)
const decisionTone = (
  decision: ClientRequestListRow['disposition']
): StatusTone => {
  if (decision === 'pending') return 'warning'
  return decision === 'rejected' ||
    decision === 'duplicate' ||
    decision === 'deferred'
    ? 'neutral'
    : 'info'
}

/** The CRM keeps the words of its own requests. */
const subjectOf = ({ subject, fromCrm, number }: ClientRequestListRow) =>
  subject ??
  `${fromCrm ? 'CRM request' : 'Request'} ${formatClientRequestNumber(number)}`

const definition: ListDefinition<ClientRequestListRow> = {
  copy: {
    section: 'Client requests',
    noun: 'client requests',
    empty: {
      title: 'No client requests yet',
      description: 'What customers ask for waits here until someone decides.',
    },
    noResults: { title: 'No client requests match' },
    error: { title: 'Client requests could not be loaded' },
  },
  searchPlaceholder: 'Search requests…',
  href: ({ id }) => requestDetailHref(id),
  columns: (context) => ({
    request: {
      cell: (request) => (
        <RecordName
          name={subjectOf(request)}
          href={requestDetailHref(request.id)}
          detail={`${formatClientRequestNumber(request.number)}${request.fromCrm ? ' · From the CRM' : ''}`}
        />
      ),
    },
    customer: {
      cell: ({ billingCustomerId, customerName }) => (
        <CustomerCell id={billingCustomerId} name={customerName} />
      ),
    },
    type: {
      cell: ({ classification }) =>
        choiceLabel(RESOURCE, 'type', classification),
      cellClassName: 'text-fg-muted',
    },
    decision: {
      cell: ({ disposition }) => (
        <StatusCell
          label={decisionLabel(disposition)}
          tone={decisionTone(disposition)}
        />
      ),
    },
    engagement: {
      cell: ({ engagement }) => <EngagementCell engagement={engagement} />,
    },
    suggestion: {
      cell: ({ suggestion }) => (suggestion ? decisionLabel(suggestion) : NONE),
      cellClassName: 'text-fg-muted',
    },
    received: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    project: {
      cell: ({ project }) => (
        <ProjectCell id={project?.id} name={project?.name ?? null} />
      ),
    },
    decidedBy: {
      cell: ({ decidedByUserId }) => (
        <PersonCell id={decidedByUserId} {...context} />
      ),
    },
    decided: {
      cell: ({ decidedAt }) => <DateCell value={decidedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: (request) => `Open ${subjectOf(request)}`,
    primary: subjectOf,
    secondary: ({ disposition, customerName, classification }) => [
      decisionLabel(disposition),
      customerName,
      choiceLabel(RESOURCE, 'type', classification),
    ],
    meta: ({ createdAt }) => formatDate(createdAt),
  }),
  groupValue: (request, field) => {
    switch (field) {
      case 'decision':
        return request.disposition
      case 'type':
        return request.classification
      case 'customer':
        return request.billingCustomerId
      case 'engagement':
        return request.engagement?.id ?? null
      default:
        return field === 'project' ? (request.project?.id ?? null) : null
    }
  },
  groupLabel: (request, field) =>
    field === 'project'
      ? (request.project?.name ?? 'No project')
      : customerGroupLabel(request, field),
}

const ACTIONS: PageAction[] = [
  {
    id: ADD,
    kind: 'command',
    command: ADD,
    label: 'Log request',
    icon: <PlusIcon aria-hidden="true" />,
    placement: 'primary',
  },
  {
    id: IMPORT,
    kind: 'command',
    command: IMPORT,
    label: 'Import from the CRM',
    icon: <ArrowDownTrayIcon aria-hidden="true" />,
    placement: 'overflow',
  },
]

/** What customers asked for, and what was decided about it. */
export function ClientRequestsList({
  served,
  canEdit,
}: {
  served: ServedRows<ListPage<ClientRequestListRow>>
  canEdit: boolean
}) {
  const [open, setOpen] = useState<'log' | 'import' | null>(null)
  const commands = useMemo(
    () => ({
      [ADD]: () => setOpen('log'),
      [IMPORT]: () => setOpen('import'),
    }),
    []
  )
  useActionCommands(commands)
  const typeField = (
    <ChoiceField
      name="classification"
      label="Type"
      options={fieldOptions(RESOURCE, 'type')}
      defaultValue="inquiry"
    />
  )
  return (
    <>
      <ListSection
        definition={definition}
        served={served}
        actions={canEdit ? ACTIONS : undefined}
        emptyAction={
          canEdit
            ? { label: 'Log request', onSelect: commands[ADD] }
            : undefined
        }
      />
      {open === 'log' ? (
        <FormDialog
          title="Log request"
          submitLabel="Log"
          onClose={() => setOpen(null)}
          onSubmit={addClientRequest}
        >
          <TextField name="subject" label="Subject" required autoFocus />
          <LongTextField name="body" label="Details" required />
          <div className="grid gap-4 sm:grid-cols-2">
            <RecordField
              name="billingCustomerId"
              label="Customer"
              record="customer"
              required
            />
            {typeField}
            <EngagementField />
            <RecordField name="projectId" label="Project" record="project" />
          </div>
          <TextField name="requesterContactId" label="Billing contact ID" />
        </FormDialog>
      ) : null}
      {open === 'import' ? (
        <FormDialog
          title="Import from the CRM"
          description="The conversation stays in the CRM; the request here links to it."
          submitLabel="Import"
          onClose={() => setOpen(null)}
          onSubmit={importCrmRequest}
        >
          <TextField
            name="crmRequestId"
            label="CRM request ID"
            required
            autoFocus
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {typeField}
            <RecordField
              name="billingCustomerId"
              label="Customer, if not the CRM’s"
              record="customer"
            />
            <EngagementField />
            <RecordField name="projectId" label="Project" record="project" />
          </div>
        </FormDialog>
      ) : null}
    </>
  )
}
