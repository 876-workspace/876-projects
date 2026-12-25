'use client'

import Link from 'next/link'
import { useParams, usePathname } from 'next/navigation'
import { Suspense, useEffect, useId, useRef, type ReactNode } from 'react'

import {
  routePatternFor,
  setScrubbedRoutePattern,
} from '../analytics/route-scrub'
import { useRecordCollectionHref } from '../lib/collection-state'

import { cn } from '../lib/utils'
import type { ResourceNotFoundProps } from './types'

/**
 * A resource-specific not-found state. It fetches nothing, so it renders the
 * same whether the record is missing or the viewer may not know it exists
 * (D02). No red, no retry: nothing failed. Focus moves to the heading after a
 * client navigation so screen readers announce the change.
 */
export function ResourceNotFound({
  definition,
  variant = 'record',
  backHref,
  showStatusLabel,
  renderBackLink,
  className,
  onViewed,
}: ResourceNotFoundProps) {
  const headingId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const Icon = definition.icon
  const isPublic = variant === 'public'
  const statusLabel = !isPublic && (showStatusLabel ?? true)
  const href = isPublic ? undefined : backHref
  const Heading = variant === 'embedded' ? 'h2' : 'h1'

  const pathname = usePathname()
  const params = useParams()
  const routePattern =
    variant === 'page' ? '/[unknown]' : routePatternFor(pathname, params)
  const onViewedRef = useRef(onViewed)
  useEffect(() => {
    onViewedRef.current = onViewed
  }, [onViewed])

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [])

  // Scrub URLs from every event while this state is on screen (D06).
  useEffect(() => {
    setScrubbedRoutePattern(routePattern)
    onViewedRef.current?.({ routePattern, presentation: variant })
    return () => setScrubbedRoutePattern(null)
  }, [routePattern, variant])

  const renderLink = (target: string): ReactNode =>
    renderBackLink ? (
      renderBackLink({ href: target, label: definition.backLabel })
    ) : (
      <Link
        href={target}
        className="text-sm font-medium underline underline-offset-4"
      >
        {definition.backLabel}
      </Link>
    )

  return (
    <section
      role="status"
      aria-labelledby={headingId}
      data-slot="resource-not-found"
      data-variant={variant}
      className={cn(
        'flex w-full min-w-0 flex-col items-center justify-center gap-3 px-4 py-12 text-center text-balance',
        variant !== 'embedded' && 'min-h-[50dvh]',
        className
      )}
    >
      <div
        aria-hidden="true"
        className="bg-muted text-muted-foreground mb-1 flex size-12 items-center justify-center rounded-2xl [&_svg]:size-6"
      >
        <Icon />
      </div>
      {statusLabel ? (
        <p className="text-muted-foreground text-xs font-medium tracking-wide">
          404
        </p>
      ) : null}
      <Heading
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold outline-none"
      >
        {definition.title}
      </Heading>
      <p className="text-muted-foreground max-w-sm text-sm">
        {definition.description}
      </p>
      {href ? (
        <div className="mt-3">
          {variant === 'record' || variant === 'embedded' ? (
            <Suspense fallback={renderLink(href)}>
              <CollectionBackLink href={href} render={renderLink} />
            </Suspense>
          ) : (
            renderLink(href)
          )}
        </div>
      ) : null}
    </section>
  )
}

/**
 * Returns the viewer to the filtered list or saved view they came from (D03).
 * The context comes from the current address, scoped to the collection the
 * app named, so only an internal same-collection destination is possible.
 */
function CollectionBackLink({
  href,
  render,
}: {
  href: string
  render: (target: string) => ReactNode
}) {
  const internal = href.startsWith('/') && !href.startsWith('//')
  const scope = internal ? (href.split(/[?#]/)[0] ?? href) : ''
  const hrefFor = useRecordCollectionHref(scope)
  return <>{render(internal ? hrefFor(href) : href)}</>
}
