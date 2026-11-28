import type { ReactNode } from 'react'
import {
  canAccess,
  PORTAL_SECTIONS,
  portalEngagementHref,
  type PortalSection,
} from './constants.js'

/** Frame for one engagement: its name and only the sections the contact may open. */
export function PortalShell({
  baseHref,
  engagementId,
  title,
  capabilities,
  active,
  error,
  children,
}: {
  baseHref: string
  engagementId: string
  title: string
  capabilities: readonly string[]
  active: PortalSection
  error?: string | undefined
  children: ReactNode
}): ReactNode {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6" data-testid="portal-shell">
      <div className="border-b pb-3">
        <a href={baseHref} className="text-primary text-xs hover:underline">
          All projects
        </a>
        <h1 className="mt-1 text-xl font-semibold">{title}</h1>
      </div>
      <nav
        aria-label="Project sections"
        className="flex flex-wrap gap-1 border-b pb-1 text-sm"
        data-testid="portal-nav"
      >
        {PORTAL_SECTIONS.filter((section) =>
          canAccess(capabilities, section.requires)
        ).map((section) => (
          <a
            key={section.key}
            href={portalEngagementHref(baseHref, engagementId, section.segment)}
            aria-current={active === section.key ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 font-medium ${
              active === section.key
                ? 'border-primary text-primary'
                : 'text-muted-foreground hover:text-foreground border-transparent'
            }`}
          >
            {section.label}
          </a>
        ))}
      </nav>
      {error ? (
        <div
          role="alert"
          data-testid="portal-action-error"
          className="border-destructive/40 text-destructive rounded border p-3 text-sm"
        >
          {error}
        </div>
      ) : null}
      {children}
    </div>
  )
}
