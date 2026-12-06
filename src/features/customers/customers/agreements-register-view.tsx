import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type { AgreementDto } from '@876/projects/customers'
import { engagementDetailHref } from '../data/hrefs.js'
import { formatUnixDay } from './constants.js'
import {
  CustomersSubnav,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  type FormAction,
} from './shared.js'
import { AgreementUploadForm } from './agreement-upload-form.js'
import type { AgreementUploadSession } from '@876/projects/customers'

export function AgreementsRegisterView({
  agreements,
  onCreate,
  onTransition,
  onStartUpload,
  onExecute,
}: {
  agreements: readonly AgreementDto[]
  onCreate: FormAction
  onTransition: FormAction
  onStartUpload: (
    id: string,
    name: string,
    size: number
  ) => Promise<
    | { session: AgreementUploadSession; error?: never }
    | { error: string; session?: never }
  >
  onExecute: (id: string, sessionId: string) => Promise<void>
}): ReactNode {
  return (
    <div className="space-y-4" data-testid="agreements-register">
      <CustomersSubnav active="agreements" />
      <PageTitle>Agreements</PageTitle>
      {agreements.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No agreements recorded yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Agreement</th>
                <th>Type</th>
                <th>Status</th>
                <th>Customer</th>
                <th>Engagement</th>
                <th>Effective</th>
              </tr>
            </thead>
            <tbody>
              {agreements.map((agreement) => (
                <tr key={agreement.id} className="border-t">
                  <td className="p-2">
                    {agreement.title}{' '}
                    <span className="text-muted-foreground">
                      #{agreement.number}
                    </span>
                  </td>
                  <td className="p-2">{agreement.type}</td>
                  <td className="p-2">
                    {agreement.status.replaceAll('_', ' ')}
                  </td>
                  <td className="p-2">{agreement.billingCustomerId}</td>
                  <td className="p-2">
                    {agreement.engagementId ? (
                      <a
                        className="text-primary hover:underline"
                        href={engagementDetailHref(agreement.engagementId)}
                      >
                        {agreement.engagementId}
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="p-2">
                    {agreement.effectiveAt == null
                      ? '—'
                      : formatUnixDay(agreement.effectiveAt)}
                    {['draft', 'internal_review', 'executed'].includes(
                      agreement.status
                    ) ? (
                      <form action={onTransition}>
                        <input type="hidden" name="id" value={agreement.id} />
                        <select
                          name="status"
                          aria-label={`Transition ${agreement.title}`}
                          className={INPUT_CLASS}
                        >
                          {(agreement.status === 'draft'
                            ? ['internal_review']
                            : agreement.status === 'internal_review'
                              ? ['sent']
                              : ['superseded', 'expired', 'terminated']
                          ).map((status) => (
                            <option key={status} value={status}>
                              {status.replaceAll('_', ' ')}
                            </option>
                          ))}
                        </select>
                        <button className={PRIMARY_BUTTON_CLASS}>
                          Transition
                        </button>
                      </form>
                    ) : null}
                    {agreement.status === 'sent' ? (
                      <AgreementUploadForm
                        id={agreement.id}
                        title={agreement.title}
                        start={onStartUpload}
                        execute={onExecute}
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form
        action={onCreate}
        className="flex flex-wrap items-end gap-2 rounded border p-3"
        data-testid="create-agreement-form"
      >
        <label>
          Customer ID{' '}
          <input name="billingCustomerId" required className={INPUT_CLASS} />
        </label>
        <label>
          Engagement ID <input name="engagementId" className={INPUT_CLASS} />
        </label>
        <label>
          Type{' '}
          <select name="type" className={INPUT_CLASS}>
            {['msa', 'sow', 'nda', 'dpa', 'maintenance', 'other'].map(
              (type) => (
                <option key={type} value={type}>
                  {type.toUpperCase()}
                </option>
              )
            )}
          </select>
        </label>
        <label>
          Title <input name="title" required className={INPUT_CLASS} />
        </label>
        <button className={PRIMARY_BUTTON_CLASS}>Create agreement</button>
      </form>
    </div>
  )
}
