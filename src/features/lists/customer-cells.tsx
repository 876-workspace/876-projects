import Link from 'next/link'
import { RESOURCE_VIEWS } from '@876/projects/views'
import type { ListRows } from '@876/projects/contracts'

import {
  customerDetailHref,
  engagementDetailHref,
} from '@/features/customers/data/hrefs'

import { CustomerMark } from '@/design-system/primitives/record-mark'

import { NONE } from './list-cells'

const LINK =
  'block truncate rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)'

/** A customer, whose name comes from billing and may be out of reach. */
export const CustomerCell = ({
  id,
  name,
}: {
  id: string
  name: string | null
}) => (
  <span className="flex min-w-0 items-center gap-2">
    {name ? <CustomerMark name={name} /> : null}
    <Link href={customerDetailHref(id)} className={`min-w-0 ${LINK}`}>
      {name ?? <span className="text-fg-muted">Name unavailable</span>}
    </Link>
  </span>
)

export const EngagementCell = ({
  engagement,
}: {
  engagement: { id: string; key: string; name: string } | null
}) =>
  engagement ? (
    <Link
      href={engagementDetailHref(engagement.id)}
      title={`${engagement.key} ${engagement.name}`}
      className={LINK}
    >
      {engagement.name}
    </Link>
  ) : (
    NONE
  )

/** The name of a group of rows by customer or engagement. */
export const customerGroupLabel = (
  row: {
    customerName: string | null
    engagement?: { name: string } | null
  },
  field: string
): string | undefined => {
  if (field === 'customer') return row.customerName ?? 'Name unavailable'
  if (field === 'engagement') return row.engagement?.name ?? 'No engagement'
  return undefined
}

/** The choices of a field, as its filter and a form name them. */
export const fieldOptions = (
  resource: keyof ListRows,
  field: string,
  only?: readonly string[]
) => {
  const options = RESOURCE_VIEWS[resource]!.fieldsById[field]?.options ?? []
  return only ? options.filter(({ value }) => only.includes(value)) : options
}
