'use client'

import Link from 'next/link'
import { useParams, usePathname } from 'next/navigation'

import {
  ResourceNotFound,
  type ResourceNotFoundVariant,
} from '@/components/ui/not-found'
import {
  routePattern,
  scrubVitalsRoute,
} from '@/design-system/adaptive/pwa/vitals'
import { buttonVariants } from '@/design-system/primitives/button'

import { NOT_FOUND_RESOURCES, type NotFoundResource } from './resources'

/** Projects' not-found state for one kind of record. */
export function ProjectsResourceNotFound({
  resource,
  backHref,
  variant,
}: {
  resource: NotFoundResource
  /** The list the record belongs to. Public pages have none. */
  backHref?: string
  variant?: ResourceNotFoundVariant
}) {
  const pathname = usePathname()
  const params = useParams()
  return (
    <ResourceNotFound
      definition={NOT_FOUND_RESOURCES[resource]}
      variant={variant ?? (resource === 'page' ? 'page' : 'record')}
      backHref={backHref}
      // An unknown address has no route parameters to stand in for its parts,
      // so performance reports get the pattern this page reports instead.
      onViewed={(view) =>
        scrubVitalsRoute(
          routePattern(
            pathname ?? '/',
            (params ?? {}) as Record<string, string | string[] | undefined>
          ),
          view.routePattern
        )
      }
      renderBackLink={({ href, label }) => (
        <Link href={href} className={buttonVariants({ variant: 'outline' })}>
          {label}
        </Link>
      )}
    />
  )
}
