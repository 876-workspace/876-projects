import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type { DocumentEntryDto } from '@876/projects/customers'
import {
  CustomersSubnav,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  type FormAction,
} from './shared.js'

export function DocumentRegisterView({
  entries,
  subjectType,
  subjectId,
  onCreate,
  onUpdate,
  onDelete,
}: {
  entries: readonly DocumentEntryDto[]
  subjectType: string
  subjectId: string
  onCreate: FormAction
  onUpdate: FormAction
  onDelete: FormAction
}): ReactNode {
  return (
    <div className="space-y-4">
      <CustomersSubnav active="documents" />
      <PageTitle>Document register</PageTitle>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label>
          Subject type{' '}
          <select
            name="subjectType"
            defaultValue={subjectType}
            className={INPUT_CLASS}
          >
            {[
              'customer',
              'engagement',
              'project',
              'change_order',
              'agreement',
              'deliverable',
            ].map((value) => (
              <option key={value} value={value}>
                {value.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          Subject ID{' '}
          <input
            name="subjectId"
            required
            defaultValue={subjectId}
            className={INPUT_CLASS}
          />
        </label>
        <button className={PRIMARY_BUTTON_CLASS}>Show documents</button>
      </form>
      {subjectId ? (
        <>
          {entries.length ? (
            <ul className="space-y-2">
              {entries.map((entry) => (
                <li key={entry.id} className="rounded border p-3">
                  <strong>{entry.title}</strong> · {entry.docType} ·{' '}
                  {entry.audience}
                  {entry.vaultPointer ? (
                    <p>
                      Vault pointer: <code>{entry.vaultPointer}</code>
                    </p>
                  ) : null}
                  {entry.storageFileId ? (
                    <p>File: {entry.storageFileId}</p>
                  ) : null}
                  {entry.projectsDocId ? (
                    <p>Document: {entry.projectsDocId}</p>
                  ) : null}
                  <form action={onUpdate}>
                    <input type="hidden" name="id" value={entry.id} />
                    <label>
                      Status{' '}
                      <select
                        name="status"
                        defaultValue={entry.status}
                        className={INPUT_CLASS}
                      >
                        {[
                          'requested',
                          'received',
                          'draft',
                          'approved',
                          'final',
                        ].map((status) => (
                          <option key={status}>{status}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        name="required"
                        defaultChecked={entry.required}
                      />{' '}
                      Required
                    </label>
                    <button className={PRIMARY_BUTTON_CLASS}>Save</button>
                  </form>
                  <form action={onDelete}>
                    <input type="hidden" name="id" value={entry.id} />
                    <button className="text-destructive text-sm">Delete</button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p>No documents recorded for this subject.</p>
          )}
          <form
            action={onCreate}
            className="flex flex-wrap items-end gap-2 rounded border p-3"
            data-testid="create-document-form"
          >
            <label>
              Title <input name="title" required className={INPUT_CLASS} />
            </label>
            <label>
              Document type{' '}
              <input name="docType" required className={INPUT_CLASS} />
            </label>
            <label>
              Vault pointer{' '}
              <input
                name="vaultPointer"
                placeholder="vault://..."
                className={INPUT_CLASS}
              />
            </label>
            <label>
              File ID <input name="storageFileId" className={INPUT_CLASS} />
            </label>
            <label>
              Document ID <input name="projectsDocId" className={INPUT_CLASS} />
            </label>
            <label>
              Audience{' '}
              <select name="audience" className={INPUT_CLASS}>
                <option>internal</option>
                <option>client</option>
                <option>restricted</option>
              </select>
            </label>
            <label>
              <input name="required" type="checkbox" /> Required
            </label>
            <button className={PRIMARY_BUTTON_CLASS}>Add document</button>
          </form>
        </>
      ) : (
        <p>Select a subject to see its documents.</p>
      )}
    </div>
  )
}
