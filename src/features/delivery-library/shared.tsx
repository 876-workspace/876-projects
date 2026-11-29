import type { ReactNode } from 'react'
import {
  D08_DRAFT_NOTICE,
  deliveryLibraryHref,
  deliveryLibrarySelectHref,
  formatResourceKind,
} from './constants'

export type FormAction = (formData: FormData) => Promise<void>

export const PRIMARY_BUTTON_CLASS =
  'rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90'

export const SECONDARY_BUTTON_CLASS =
  'rounded border px-2.5 py-1 text-xs font-medium hover:bg-muted'

export const DESTRUCTIVE_BUTTON_CLASS =
  'rounded border px-2 py-1 text-xs text-destructive hover:bg-destructive/10'

export const INPUT_CLASS =
  'rounded border bg-background px-2.5 py-1.5 text-sm text-foreground'

export type PinnedResourceRow = {
  kind: string
  key: string
  path: string
  commitSha: string
  checksum?: string
  sourceRepositoryId?: string
  upstreamSourceUrl?: string
  upstreamLicense?: string
  upstreamCommitSha?: string
}

export function DeliveryLibrarySubnav({
  active,
}: {
  active: 'catalog' | 'select'
}): ReactNode {
  return (
    <nav
      aria-label="Delivery Library navigation"
      data-testid="delivery-library-subnav"
      className="flex flex-wrap items-center gap-2 border-b pb-3 text-sm"
    >
      <a
        href={deliveryLibraryHref()}
        className={
          active === 'catalog'
            ? 'rounded bg-muted px-3 py-1.5 font-medium text-foreground'
            : 'rounded px-3 py-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
        }
      >
        Catalog
      </a>
      <a
        href={deliveryLibrarySelectHref()}
        className={
          active === 'select'
            ? 'rounded bg-muted px-3 py-1.5 font-medium text-foreground'
            : 'rounded px-3 py-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
        }
      >
        Pick services for an engagement
      </a>
    </nav>
  )
}

export function CommitShaBadge({
  sha,
  label,
}: {
  sha: string
  label?: string
}): ReactNode {
  return (
    <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
      {label ? <span className="font-sans text-muted-foreground">{label}:</span> : null}
      <code>{sha}</code>
    </span>
  )
}

export function LicenseBadge({
  license,
}: {
  license: string
}): ReactNode {
  return (
    <span className="inline-flex items-center rounded bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
      {license}
    </span>
  )
}

export function D08DraftBanner({
  message = D08_DRAFT_NOTICE,
}: {
  message?: string
}): ReactNode {
  return (
    <div
      role="status"
      data-testid="d08-draft-banner"
      className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200"
    >
      <p className="font-medium">{message}</p>
    </div>
  )
}

export function PinnedResourceTable({
  resources,
  testId = 'pinned-resources-table',
}: {
  resources: readonly PinnedResourceRow[]
  testId?: string
}): ReactNode {
  if (resources.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid={`${testId}-empty`}>
        No pinned library resources recorded.
      </p>
    )
  }

  return (
    <div className="overflow-x-auto rounded border">
      <table className="w-full text-left text-sm" data-testid={testId}>
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Kind</th>
            <th className="px-3 py-2 font-medium">Key</th>
            <th className="px-3 py-2 font-medium">Path</th>
            <th className="px-3 py-2 font-medium">Commit SHA</th>
            <th className="px-3 py-2 font-medium">Upstream / License</th>
          </tr>
        </thead>
        <tbody>
          {resources.map((resource) => (
            <tr
              key={`${resource.kind}:${resource.key}:${resource.path}`}
              className="border-b last:border-b-0"
            >
              <td className="px-3 py-2">
                <span className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                  {formatResourceKind(resource.kind)}
                </span>
              </td>
              <td className="px-3 py-2 font-medium">{resource.key}</td>
              <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                {resource.path}
              </td>
              <td className="px-3 py-2 font-mono text-xs">{resource.commitSha}</td>
              <td className="px-3 py-2 text-xs text-muted-foreground">
                {resource.upstreamLicense ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <LicenseBadge license={resource.upstreamLicense} />
                    {resource.upstreamCommitSha ? (
                      <code className="font-mono">{resource.upstreamCommitSha}</code>
                    ) : null}
                  </div>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
