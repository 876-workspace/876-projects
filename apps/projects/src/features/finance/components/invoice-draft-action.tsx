'use client'

import { Button } from '@876/ui/button'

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
    <div className="876-card space-y-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Invoice handoff</h3>
        <Button type="button" variant="info" disabled={!canInvoice} onClick={openInvoice}>
          Create invoice in Invoice
        </Button>
      </div>
      {!canInvoice ? (
        <p className="text-muted-foreground text-sm">
          Invoicing needs a linked Billing project with a billable basis. Money lives in
          Billing now — Projects no longer creates invoice drafts.
        </p>
      ) : (
        <p className="text-muted-foreground text-sm">
          Drafts are created in Invoice/Books from approved Time. Hour budgets stay here.
        </p>
      )}
      <div className="flex gap-2">
        <a href={booksHref} className="text-info text-sm font-medium hover:underline">
          Open in Books
        </a>
      </div>
    </div>
  )
}
