import { Page } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export default function SoftwareLoading() {
  return (
    <Page role="status" aria-label="Loading software">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="mt-4 h-14 w-full" />
      <Skeleton className="mt-2 h-14 w-full" />
      <Skeleton className="mt-2 h-14 w-full" />
    </Page>
  )
}
