'use client'

import { useMemo, useState } from 'react'
import type { ApprovalListRow } from '@876/projects/contracts'

import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PlusIcon } from '@/components/ui/icons'
import {
  APPROVAL_TERMINAL_DECISIONS,
  INTERNAL_APPROVAL_METHODS,
  PHASE03_APPROVAL_SUBJECT_TYPES,
} from '@/features/customers/customers/constants'
import {
  changeOrderDetailHref,
  engagementDetailHref,
} from '@/features/customers/data/hrefs'
import {
  addApproval,
  recordDecision,
} from '@/features/customers/data/list-actions'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import { fieldOptions } from './customer-cells'
import { FormDialog, formText } from './form-dialog'
import { ChoiceField, TextField } from './form-inputs'
import {
  choiceLabel,
  DateCell,
  NONE,
  PersonCell,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const RESOURCE = 'projects.approvals'
const ADD = 'approvals.add'

const TONES: Readonly<Record<ApprovalListRow['decision'], StatusTone>> = {
  pending: 'warning',
  approved: 'positive',
  conditional: 'info',
  rejected: 'negative',
}

const label = (field: string, value: string) =>
  choiceLabel(RESOURCE, field, value)
const subjectOf = ({ subjectName, subjectType }: ApprovalListRow) =>
  subjectName ?? label('subject', subjectType)

/** Where the approval's record is; a handover is a part of its engagement. */
const subjectHref = ({
  subjectType,
  subjectId,
  engagement,
}: ApprovalListRow) => {
  if (subjectType === 'change_order') return changeOrderDetailHref(subjectId)
  return engagement ? engagementDetailHref(engagement.id) : undefined
}

const definition: ListDefinition<ApprovalListRow> = {
  copy: {
    section: 'Approvals',
    noun: 'approvals',
    empty: {
      title: 'No approvals yet',
      description: 'Scope, changes and deliverables that need a yes show here.',
    },
    noResults: { title: 'No approvals match' },
    error: { title: 'Approvals could not be loaded' },
  },
  searchPlaceholder: 'Search approvals…',
  href: subjectHref,
  columns: (context) => ({
    approval: {
      cell: (approval) => (
        <RecordName
          name={subjectOf(approval)}
          href={subjectHref(approval)}
          detail={[
            approval.subjectName
              ? label('subject', approval.subjectType)
              : null,
            approval.engagement?.name,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      ),
    },
    kind: {
      cell: ({ kind }) => label('kind', kind),
      cellClassName: 'text-fg-muted',
    },
    decision: {
      cell: ({ decision }) => (
        <StatusCell
          label={label('decision', decision)}
          tone={TONES[decision]}
        />
      ),
    },
    requestedBy: {
      cell: ({ requestedByUserId }) => (
        <PersonCell id={requestedByUserId} {...context} />
      ),
    },
    requested: {
      cell: ({ requestedAt }) => <DateCell value={requestedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    decided: {
      cell: ({ decidedAt }) => <DateCell value={decidedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    method: {
      cell: ({ method }) => (method ? label('method', method) : NONE),
      cellClassName: 'text-fg-muted',
    },
    exceptions: {
      cell: ({ exceptions }) =>
        exceptions ? (
          <span className="block truncate" title={exceptions}>
            {exceptions}
          </span>
        ) : (
          NONE
        ),
    },
    hash: {
      cell: ({ subjectHash }) => (
        <code
          className="text-fg-muted text-caption block truncate"
          title={subjectHash}
        >
          {subjectHash}
        </code>
      ),
    },
  }),
  phoneRow: () => ({
    label: (approval) => `Open ${subjectOf(approval)}`,
    primary: subjectOf,
    secondary: ({ decision, kind, engagement }) => [
      label('decision', decision),
      label('kind', kind),
      engagement?.name,
    ],
    meta: ({ decidedAt, requestedAt }) => formatDate(decidedAt ?? requestedAt),
  }),
  groupValue: (approval, field) => {
    switch (field) {
      case 'decision':
        return approval.decision
      case 'subject':
        return approval.subjectType
      case 'kind':
        return approval.kind
      case 'method':
        return approval.method
      default:
        return field === 'requestedBy' ? approval.requestedByUserId : null
    }
  },
}

const ACTIONS: PageAction[] = [
  {
    id: ADD,
    kind: 'command',
    command: ADD,
    label: 'Request approval',
    icon: <PlusIcon aria-hidden="true" />,
    placement: 'primary',
  },
]

/** What waits for a yes, and what was decided, with how it was given. */
export function ApprovalsList({
  served,
  canEdit,
}: {
  served: ServedRows<ListPage<ApprovalListRow>>
  canEdit: boolean
}) {
  const [open, setOpen] = useState<'request' | ApprovalListRow | null>(null)
  const add = () => setOpen('request')
  useActionCommands({ [ADD]: add })
  const withActions = useMemo<ListDefinition<ApprovalListRow>>(
    () =>
      canEdit
        ? {
            ...definition,
            rowActions: (approval) =>
              approval.decision === 'pending'
                ? [
                    {
                      label: 'Record decision…',
                      onSelect: () => setOpen(approval),
                    },
                  ]
                : [],
          }
        : definition,
    [canEdit]
  )
  const close = () => setOpen(null)
  return (
    <>
      <ListSection
        definition={withActions}
        served={served}
        actions={canEdit ? ACTIONS : undefined}
        emptyAction={
          canEdit ? { label: 'Request approval', onSelect: add } : undefined
        }
      />
      {open === 'request' ? (
        <FormDialog
          title="Request approval"
          submitLabel="Request"
          onClose={close}
          onSubmit={addApproval}
        >
          <ChoiceField
            name="subjectType"
            label="What it is for"
            options={fieldOptions(
              RESOURCE,
              'subject',
              PHASE03_APPROVAL_SUBJECT_TYPES
            )}
          />
          <TextField name="subjectId" label="Its ID" required />
          <ChoiceField
            name="kind"
            label="Who decides"
            options={fieldOptions(RESOURCE, 'kind')}
            defaultValue="internal"
          />
          <TextField name="approverContactId" label="Billing contact ID" />
        </FormDialog>
      ) : open ? (
        <DecisionDialog key={open.id} approval={open} onClose={close} />
      ) : null}
    </>
  )
}

/** Records what someone decided outside the client portal. */
function DecisionDialog({
  approval,
  onClose,
}: {
  approval: ApprovalListRow
  onClose: () => void
}) {
  const [decision, setDecision] = useState('approved')
  return (
    <FormDialog
      title="Record decision"
      description={subjectOf(approval)}
      submitLabel="Record"
      onClose={onClose}
      onSubmit={async (form) =>
        decision === 'conditional' && !formText(form, 'exceptions')
          ? { ok: false, message: 'Enter the conditions.' }
          : recordDecision(approval.id, form)
      }
    >
      <ChoiceField
        name="decision"
        label="Decision"
        options={fieldOptions(
          RESOURCE,
          'decision',
          APPROVAL_TERMINAL_DECISIONS
        )}
        defaultValue={decision}
        onChange={setDecision}
      />
      <ChoiceField
        name="method"
        label="Given by"
        options={fieldOptions(RESOURCE, 'method', INTERNAL_APPROVAL_METHODS)}
        defaultValue="upload"
      />
      <TextField
        name="exceptions"
        label="Conditions"
        required={decision === 'conditional'}
      />
      <TextField name="evidenceFileId" label="Evidence file ID" />
      <TextField name="approverContactId" label="Billing contact ID" />
    </FormDialog>
  )
}
