'use client'

import { useMemo, useState } from 'react'
import type { AgreementListRow } from '@876/projects/contracts'

import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PlusIcon } from '@/components/ui/icons'
import { engagementDetailHref } from '@/features/customers/data/hrefs'
import {
  addAgreement,
  moveAgreement,
  signAgreement,
  startAgreementUpload,
} from '@/features/customers/data/list-actions'
import { uploadAgreementFile } from '@/features/customers/data/upload-agreement-file'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  CustomerCell,
  customerGroupLabel,
  EngagementCell,
  fieldOptions,
} from './customer-cells'
import { FormDialog, type FormResult } from './form-dialog'
import {
  ChoiceField,
  EngagementField,
  RecordField,
  TextField,
} from './form-inputs'
import { choiceLabel, DateCell, RecordName, StatusCell } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const RESOURCE = 'projects.agreements'
const ADD = 'agreements.add'
const statusLabel = (status: string) => choiceLabel(RESOURCE, 'status', status)

const TONES: Readonly<Record<string, StatusTone>> = {
  internal_review: 'info',
  sent: 'info',
  executed: 'positive',
  expired: 'warning',
  terminated: 'negative',
}

/** The steps from each status that a person takes by hand. */
const STEPS: Readonly<
  Record<string, readonly { to: string; label: string }[]>
> = {
  draft: [{ to: 'internal_review', label: 'Send to internal review' }],
  internal_review: [{ to: 'sent', label: 'Mark as sent' }],
  executed: [
    { to: 'superseded', label: 'Mark as superseded' },
    { to: 'expired', label: 'Mark as expired' },
    { to: 'terminated', label: 'Mark as terminated' },
  ],
}

const hrefOf = ({ engagement }: AgreementListRow) =>
  engagement ? engagementDetailHref(engagement.id) : undefined
const date = (value: number | null) => <DateCell value={value} />
const DATE_CELL = 'text-fg-muted tabular-nums'

const definition: ListDefinition<AgreementListRow> = {
  copy: {
    section: 'Agreements',
    noun: 'agreements',
    empty: {
      title: 'No agreements yet',
      description: 'Contracts and statements of work with customers show here.',
    },
    noResults: { title: 'No agreements match' },
    error: { title: 'Agreements could not be loaded' },
  },
  searchPlaceholder: 'Search agreements…',
  href: hrefOf,
  columns: () => ({
    agreement: {
      cell: (agreement) => (
        <RecordName
          name={agreement.title}
          href={hrefOf(agreement)}
          detail={`AGR-${agreement.number}`}
        />
      ),
    },
    type: {
      cell: ({ type }) => choiceLabel(RESOURCE, 'type', type),
      cellClassName: 'text-fg-muted',
    },
    status: {
      cell: ({ status }) => (
        <StatusCell
          label={statusLabel(status)}
          tone={TONES[status] ?? 'neutral'}
        />
      ),
    },
    customer: {
      cell: ({ billingCustomerId, customerName }) => (
        <CustomerCell id={billingCustomerId} name={customerName} />
      ),
    },
    engagement: {
      cell: ({ engagement }) => <EngagementCell engagement={engagement} />,
    },
    effective: {
      cell: ({ effectiveAt }) => date(effectiveAt),
      cellClassName: DATE_CELL,
    },
    expires: {
      cell: ({ expiresAt }) => date(expiresAt),
      cellClassName: DATE_CELL,
    },
    executed: {
      cell: ({ executedAt }) => date(executedAt),
      cellClassName: DATE_CELL,
    },
    created: {
      cell: ({ createdAt }) => date(createdAt),
      cellClassName: DATE_CELL,
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => `Open ${title}`,
    primary: ({ title }) => title,
    secondary: ({ type, status, customerName }) => [
      choiceLabel(RESOURCE, 'type', type),
      statusLabel(status),
      customerName,
    ],
    meta: ({ expiresAt }) =>
      expiresAt === null ? null : `Ends ${formatDate(expiresAt)}`,
  }),
  groupValue: (agreement, field) => {
    switch (field) {
      case 'status':
        return agreement.status
      case 'type':
        return agreement.type
      case 'customer':
        return agreement.billingCustomerId
      default:
        return field === 'engagement' ? agreement.engagementId : null
    }
  },
  groupLabel: customerGroupLabel,
}

const ACTIONS: PageAction[] = [
  {
    id: ADD,
    kind: 'command',
    command: ADD,
    label: 'New agreement',
    icon: <PlusIcon aria-hidden="true" />,
    placement: 'primary',
  },
]

/** Uploads the signed PDF, then records the agreement as executed. */
async function sign(
  { id }: AgreementListRow,
  form: FormData
): Promise<FormResult> {
  const file = form.get('file')
  if (
    !(file instanceof File) ||
    file.size === 0 ||
    file.type !== 'application/pdf'
  )
    return { ok: false, message: 'Choose the signed PDF.' }
  const upload = await startAgreementUpload(id, {
    name: file.name,
    size: file.size,
  })
  if (!upload.ok) return upload
  return (await uploadAgreementFile(file, upload.session))
    ? signAgreement(id, upload.session.id)
    : { ok: false, message: 'The signed copy could not be uploaded.' }
}

type Open =
  | { kind: 'new' }
  | { kind: 'sign'; agreement: AgreementListRow }
  | {
      kind: 'step'
      agreement: AgreementListRow
      step: { to: string; label: string }
    }

/** Contracts with customers and where each one stands. */
export function AgreementsList({
  served,
  canEdit,
}: {
  served: ServedRows<ListPage<AgreementListRow>>
  canEdit: boolean
}) {
  const [open, setOpen] = useState<Open | null>(null)
  const add = () => setOpen({ kind: 'new' })
  const close = () => setOpen(null)
  useActionCommands({ [ADD]: add })
  const withActions = useMemo<ListDefinition<AgreementListRow>>(
    () =>
      canEdit
        ? {
            ...definition,
            rowActions: (agreement) =>
              agreement.status === 'sent'
                ? [
                    {
                      label: 'Upload signed copy…',
                      onSelect: () => setOpen({ kind: 'sign', agreement }),
                    },
                  ]
                : (STEPS[agreement.status] ?? []).map((step) => ({
                    label: `${step.label}…`,
                    destructive: step.to === 'terminated',
                    onSelect: () => setOpen({ kind: 'step', agreement, step }),
                  })),
          }
        : definition,
    [canEdit]
  )
  return (
    <>
      <ListSection
        definition={withActions}
        served={served}
        actions={canEdit ? ACTIONS : undefined}
        emptyAction={
          canEdit ? { label: 'New agreement', onSelect: add } : undefined
        }
      />
      {open?.kind === 'new' ? (
        <FormDialog
          title="New agreement"
          submitLabel="Create"
          onClose={close}
          onSubmit={addAgreement}
        >
          <TextField name="title" label="Title" required autoFocus />
          <ChoiceField
            name="type"
            label="Type"
            options={fieldOptions(RESOURCE, 'type')}
          />
          <RecordField
            name="billingCustomerId"
            label="Customer"
            record="customer"
            required
          />
          <EngagementField />
        </FormDialog>
      ) : open?.kind === 'sign' ? (
        <FormDialog
          key={open.agreement.id}
          title="Upload signed copy"
          description={`${open.agreement.title}. This approves the agreement for your organization and marks it as executed.`}
          submitLabel="Approve and execute"
          onClose={close}
          onSubmit={(form) => sign(open.agreement, form)}
        >
          <TextField
            name="file"
            label="Signed PDF"
            type="file"
            accept="application/pdf"
            required
          />
        </FormDialog>
      ) : open?.kind === 'step' ? (
        <FormDialog
          key={`${open.agreement.id}:${open.step.to}`}
          title={`${open.step.label}?`}
          description={`${open.agreement.title} is now ${statusLabel(open.agreement.status).toLowerCase()}. This step can’t be taken back.`}
          submitLabel={open.step.label}
          destructive={open.step.to === 'terminated'}
          onClose={close}
          onSubmit={() => moveAgreement(open.agreement.id, open.step.to)}
        />
      ) : null}
    </>
  )
}
