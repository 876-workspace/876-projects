'use client'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

type Props = {
  projectId: string
  from: number
  to: number
  canInvoice: boolean
  unpricedMinutes: number | null
  invoiceHref: string
  booksHref: string
}

export function InvoiceDraftAction({
  projectId,
  from,
  to,
  canInvoice,
  unpricedMinutes,
  invoiceHref,
  booksHref,
}: Props) {
  void projectId
  void from
  void to
  void unpricedMinutes

  function openInvoice() {
    window.location.href = invoiceHref
  }

  return (
    <section aria-label="Invoice handoff" className="min-w-0">
      <ProjectsCard>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-fg text-[15px] leading-6 font-medium tracking-[-0.01em]">
            Invoice handoff
          </h3>
          <ProjectsButton
            type="button"
            disabled={!canInvoice}
            onClick={openInvoice}
          >
            Create invoice in Invoice
          </ProjectsButton>
        </div>
        {!canInvoice ? (
          <p className="text-fg-muted mt-1 text-[12.5px]">
            Invoicing needs a linked Billing project with a billable basis.
            Money lives in Billing now — Projects no longer creates invoice
            drafts.
          </p>
        ) : (
          <p className="text-fg-muted mt-1 text-[12.5px]">
            Drafts are created in Invoice/Books from approved Time. Hour budgets
            stay here.
          </p>
        )}
        <div className="mt-3 flex gap-4">
          <a
            href={booksHref}
            className="text-info focus-visible:outline-info rounded-sm text-[12.5px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Open in Books
          </a>
        </div>
      </ProjectsCard>
    </section>
  )
}
