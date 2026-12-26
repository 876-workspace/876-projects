import type { ComponentType, ReactNode, SVGProps } from 'react'

/** App-owned copy and icon for one kind of record (D03). */
export type ResourceNotFoundDefinition = {
  /** "Customer not found" */
  title: string
  /** "We couldn't find this customer. They may have been removed, or the link may be incorrect." */
  description: string
  /** A statically imported icon component. */
  icon: ComponentType<SVGProps<SVGSVGElement>>
  /** "Back to customers" */
  backLabel: string
}

/**
 * - `page`: an unknown address inside the app (generic copy).
 * - `record`: a missing record replacing the record page.
 * - `embedded`: a missing record inside a larger page (no page heading level).
 * - `public`: a public link; no "404" label, no back link (D05).
 */
export type ResourceNotFoundVariant = 'page' | 'record' | 'embedded' | 'public'

export type ResourceNotFoundProps = {
  definition: ResourceNotFoundDefinition
  variant?: ResourceNotFoundVariant
  /** Where the back link goes. Omitted on public pages. */
  backHref?: string
  /** Show the small "404" label (signed-in pages only, D10). Default: true except `public`. */
  showStatusLabel?: boolean
  /** Renders the back link with the app's own button primitive. */
  renderBackLink?: (props: { href: string; label: string }) => ReactNode
  className?: string
  /**
   * Called once on mount with the route pattern (ids replaced by `[param]`).
   * Apps send `resource_not_found_viewed` from here (D06).
   */
  onViewed?: (view: {
    routePattern: string
    presentation: ResourceNotFoundVariant
  }) => void
}
