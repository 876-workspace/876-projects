'use client'

import { useMemo, useState } from 'react'
import type { CustomerDocumentListRow } from '@876/projects/contracts'

import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PlusIcon } from '@/components/ui/icons'
import {
  changeOrderDetailHref,
  customerDetailHref,
  engagementDetailHref,
} from '@/features/customers/data/hrefs'
import {
  addCustomerDocument,
  changeCustomerDocument,
  removeCustomerDocument,
} from '@/features/customers/data/list-actions'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import { fieldOptions } from './customer-cells'
import { FormDialog } from './form-dialog'
import { CheckField, ChoiceField, RecordField, TextField } from './form-inputs'
import { choiceLabel, DateCell, RecordName, StatusCell } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const RESOURCE = 'projects.customer-documents'
const ADD = 'customer-documents.add'
const label = (field: string, value: string) =>
  choiceLabel(RESOURCE, field, value)

const TONES: Readonly<Record<CustomerDocumentListRow['status'], StatusTone>> = {
  requested: 'warning',
  received: 'info',
  draft: 'neutral',
  approved: 'positive',
  final: 'positive',
}

/** The page of the record a document belongs to, where that has one. */
const SUBJECT_HREFS: Readonly<
  Partial<
    Record<CustomerDocumentListRow['subjectType'], (id: string) => string>
  >
> = {
  customer: customerDetailHref,
  engagement: engagementDetailHref,
  project: (id) => `/projects/${encodeURIComponent(id)}`,
  change_order: changeOrderDetailHref,
}

/** Where the document itself is kept; it is never kept here. */
const placeOf = ({
  vaultPointer,
  storageFileId,
  projectsDocId,
}: CustomerDocumentListRow) =>
  vaultPointer ??
  (projectsDocId ? 'In docs' : storageFileId ? 'Uploaded file' : null)

const definition: ListDefinition<CustomerDocumentListRow> = {
  copy: {
    section: 'Documents',
    noun: 'documents',
    empty: {
      title: 'No documents yet',
      description:
        'The register keeps track of documents that customers and engagements need.',
    },
    noResults: { title: 'No documents match' },
    error: { title: 'Documents could not be loaded' },
  },
  searchPlaceholder: 'Search documents…',
  columns: () => ({
    document: {
      cell: (document) => (
        <RecordName name={document.title} detail={placeOf(document)} />
      ),
    },
    type: { cell: ({ docType }) => docType, cellClassName: 'text-fg-muted' },
    status: {
      cell: ({ status }) => (
        <StatusCell label={label('status', status)} tone={TONES[status]} />
      ),
    },
    subject: {
      cell: ({ subjectType, subjectId, subjectName }) => (
        <RecordName
          name={subjectName ?? 'Name unavailable'}
          href={SUBJECT_HREFS[subjectType]?.(subjectId)}
          detail={label('subject', subjectType)}
        />
      ),
    },
    audience: {
      cell: ({ audience }) => label('audience', audience),
      cellClassName: 'text-fg-muted',
    },
    updated: {
      cell: ({ updatedAt }) => <DateCell value={updatedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    required: {
      cell: ({ required }) => (required ? 'Required' : 'Optional'),
      cellClassName: 'text-fg-muted',
    },
    created: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => title,
    primary: ({ title }) => title,
    secondary: ({ docType, status, subjectName }) => [
      docType,
      label('status', status),
      subjectName,
    ],
    meta: ({ updatedAt }) => formatDate(updatedAt),
  }),
  groupValue: (document, field) => {
    switch (field) {
      case 'status':
        return document.status
      case 'audience':
        return document.audience
      case 'subject':
        return document.subjectType
      default:
        return field === 'required' ? (document.required ? 'yes' : 'no') : null
    }
  },
}

const ACTIONS: PageAction[] = [
  {
    id: ADD,
    kind: 'command',
    command: ADD,
    label: 'Add document',
    icon: <PlusIcon aria-hidden="true" />,
    placement: 'primary',
  },
]

/** The register of documents that customers and their work need. */
export function CustomerDocumentsList({
  served,
  canEdit,
}: {
  served: ServedRows<ListPage<CustomerDocumentListRow>>
  canEdit: boolean
}) {
  const [open, setOpen] = useState<
    | { kind: 'new' }
    | { kind: 'edit' | 'delete'; document: CustomerDocumentListRow }
    | null
  >(null)
  const add = () => setOpen({ kind: 'new' })
  const close = () => setOpen(null)
  useActionCommands({ [ADD]: add })
  const withActions = useMemo<ListDefinition<CustomerDocumentListRow>>(
    () =>
      canEdit
        ? {
            ...definition,
            rowActions: (document) => [
              {
                label: 'Change status…',
                onSelect: () => setOpen({ kind: 'edit', document }),
              },
              {
                label: 'Delete…',
                destructive: true,
                onSelect: () => setOpen({ kind: 'delete', document }),
              },
            ],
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
          canEdit ? { label: 'Add document', onSelect: add } : undefined
        }
      />
      {open?.kind === 'new' ? (
        <NewDocumentDialog onClose={close} />
      ) : open?.kind === 'edit' ? (
        <FormDialog
          key={open.document.id}
          title="Change document"
          description={open.document.title}
          submitLabel="Save"
          onClose={close}
          onSubmit={(form) => changeCustomerDocument(open.document.id, form)}
        >
          <ChoiceField
            name="status"
            label="Status"
            options={fieldOptions(RESOURCE, 'status')}
            defaultValue={open.document.status}
          />
          <CheckField
            name="required"
            label="Required"
            defaultChecked={open.document.required}
          />
        </FormDialog>
      ) : open?.kind === 'delete' ? (
        <FormDialog
          key={open.document.id}
          title="Delete document?"
          description={`${open.document.title} is taken off the register. The document itself stays where it is kept.`}
          submitLabel="Delete"
          destructive
          onClose={close}
          onSubmit={() => removeCustomerDocument(open.document.id)}
        />
      ) : null}
    </>
  )
}

function NewDocumentDialog({ onClose }: { onClose: () => void }) {
  const [subject, setSubject] = useState('customer')
  return (
    <FormDialog
      title="Add document"
      submitLabel="Add"
      onClose={onClose}
      onSubmit={addCustomerDocument}
    >
      <TextField name="title" label="Title" required autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="docType"
          label="Type"
          placeholder="Insurance certificate"
          required
        />
        <ChoiceField
          name="audience"
          label="Who may see it"
          options={fieldOptions(RESOURCE, 'audience')}
          defaultValue="internal"
        />
        <ChoiceField
          name="subjectType"
          label="Belongs to"
          options={fieldOptions(RESOURCE, 'subject')}
          defaultValue={subject}
          onChange={setSubject}
        />
        {subject === 'customer' || subject === 'project' ? (
          <RecordField
            key={subject}
            name="subjectId"
            label={label('subject', subject)}
            record={subject}
            required
          />
        ) : (
          <TextField
            key={subject}
            name="subjectId"
            label={`${label('subject', subject)} ID`}
            required
          />
        )}
      </div>
      <TextField
        name="vaultPointer"
        label="Where it is kept"
        placeholder="vault://…"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="storageFileId" label="Uploaded file ID" />
        <TextField name="projectsDocId" label="Doc ID" />
      </div>
      <CheckField name="required" label="Required" />
    </FormDialog>
  )
}
