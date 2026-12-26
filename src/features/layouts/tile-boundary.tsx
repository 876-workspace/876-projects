import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { RecoverableSection } from '@/design-system/layout/recoverable-section'

/** Lets one tile load and fail by itself. */
export function TileBoundary({
  name,
  children,
}: {
  name: string
  children: ReactNode
}) {
  return (
    <RecoverableSection title={`${name} could not be loaded`}>
      <Suspense fallback={<Skeleton className="h-32 w-full" />}>
        {children}
      </Suspense>
    </RecoverableSection>
  )
}
