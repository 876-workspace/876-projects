'use client'

import { useState } from 'react'
import { financeClient } from '@/lib/client/finance'
import { Card, CardContent } from '@/design-system/data/card'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'

type Props = {
  canInvoice: boolean
  invoiceHref: string
  booksHref: string
}

export function InvoiceDraftAction({
  canInvoice,
  invoiceHref,
  booksHref,
}: Props) {
  function openInvoice() {
    window.location.href = invoiceHref
  }

  return (
    <section aria-label="Invoice handoff" className="min-w-0">
      <Card>
        <CardContent>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-fg text-heading leading-6 font-medium tracking-[-0.01em]">
              Invoice handoff
            </h3>
            <Button type="button" disabled={!canInvoice} onClick={openInvoice}>
              Create invoice in Invoice
            </Button>
          </div>
          {!canInvoice ? (
            <p className="text-fg-muted text-small mt-1">
              Invoicing needs a linked Billing project with a billable basis.
            </p>
          ) : (
            <p className="text-fg-muted text-small mt-1">
              Drafts are created in Invoice/Books from approved Time. Hour
              budgets stay here.
            </p>
          )}
          <div className="mt-3 flex gap-4">
            <a
              href={booksHref}
              className="text-info focus-visible:outline-info text-small rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Open in Books
            </a>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}

export function LocalInvoiceDraftAction({
  projectId,
  from,
  to,
  setupHref,
  newRateHref,
}: {
  projectId: string
  from: number
  to: number
  setupHref: string
  newRateHref: string
}) {
  const [pending, setPending] = useState(false)
  const [invoiceId, setInvoiceId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function createDraft() {
    setPending(true)
    setError(null)
    try {
      const result = await financeClient.createInvoiceDraft(projectId, {
        from,
        to,
      })
      if (result.data) setInvoiceId(result.data.invoiceId)
      else
        setError(result.error?.message ?? 'Unable to create the invoice draft.')
    } catch {
      setError('Unable to create the invoice draft.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Card>
      <CardContent>
        <h3 className="text-fg text-heading font-medium">Invoice draft</h3>
        <p className="text-fg-muted text-small mt-1">
          Draft an invoice for approved billable time in the selected period.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={pending || invoiceId !== null}
            onClick={createDraft}
          >
            {pending ? 'Creating draft…' : 'Create invoice draft'}
          </Button>
          <Link
            href={setupHref}
            className={buttonVariants({ variant: 'secondary' })}
          >
            Billing settings
          </Link>
          <Link
            href={newRateHref}
            className={buttonVariants({ variant: 'secondary' })}
          >
            Add rate
          </Link>
        </div>
        {invoiceId ? (
          <p role="status" className="text-small mt-3">
            Invoice draft {invoiceId} created.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-small mt-3">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
