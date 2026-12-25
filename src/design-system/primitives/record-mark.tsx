import type { ReactNode } from 'react'
import type { ViewRecordKind } from '@876/projects/views'

import { UserAvatar } from '@/components/ui/components/user-avatar'
import { CustomerAvatar } from './customer-avatar'
import { ProjectMark } from './project-mark'

/** A customer's mark beside a row or a choice. */
export const CustomerMark = ({ name }: { name: string }) => (
  <span aria-hidden="true" className="flex shrink-0">
    <CustomerAvatar name={name} shape="rounded" className="size-5 text-[9px]" />
  </span>
)

/**
 * The mark a record of this kind has everywhere, for a picker's choices.
 * Kinds without one of their own return nothing.
 */
export function recordMark(
  kind: ViewRecordKind | undefined,
  name: string
): ReactNode {
  if (kind === 'person')
    return (
      <span aria-hidden="true" className="flex shrink-0">
        <UserAvatar name={name} size="sm" />
      </span>
    )
  if (kind === 'customer') return <CustomerMark name={name} />
  if (kind === 'project')
    return (
      <span aria-hidden="true" className="flex shrink-0">
        <ProjectMark name={name} className="size-5 rounded-md text-[9px]" />
      </span>
    )
  return null
}
