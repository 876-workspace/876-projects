import type { ReactNode } from 'react'
import {
  D08_DRAFT_NOTICE,
  deliveryLibraryHref,
  deliveryLibrarySelectHref,
  formatResourceKind,
} from './constants'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'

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
            ? 'bg-muted text-foreground rounded px-3 py-1.5 font-medium'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground rounded px-3 py-1.5'
        }
      >
        Catalog
      </a>
      <a
        href={deliveryLibrarySelectHref()}
        className={
          active === 'select'
            ? 'bg-muted text-foreground rounded px-3 py-1.5 font-medium'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground rounded px-3 py-1.5'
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
    <span className="bg-muted text-foreground inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs">
      {label ? (
        <span className="text-muted-foreground font-sans">{label}:</span>
      ) : null}
      <code>{sha}</code>
    </span>
  )
}

export function LicenseBadge({ license }: { license: string }): ReactNode {
  return (
    <span className="bg-good-soft text-good-fg inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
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
      className="border-warn-line bg-warn-soft text-warn-fg rounded border p-3 text-xs"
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
      <p
        className="text-muted-foreground text-sm"
        data-testid={`${testId}-empty`}
      >
        No pinned library resources recorded.
      </p>
    )
  }

  return (
    <div className="overflow-x-auto rounded border">
      <Table data-testid={testId}>
        <TableHeader>
          <TableRow>
            <TableHead>Kind</TableHead>
            <TableHead>Key</TableHead>
            <TableHead>Path</TableHead>
            <TableHead>Commit SHA</TableHead>
            <TableHead>Upstream / License</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {resources.map((resource) => (
            <TableRow key={`${resource.kind}:${resource.key}:${resource.path}`}>
              <TableCell className="whitespace-normal">
                <span className="bg-muted text-foreground inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
                  {formatResourceKind(resource.kind)}
                </span>
              </TableCell>
              <TableCell className="font-medium whitespace-normal">
                {resource.key}
              </TableCell>
              <TableCell className="text-muted-foreground font-mono text-xs whitespace-normal">
                {resource.path}
              </TableCell>
              <TableCell className="font-mono text-xs whitespace-normal">
                {resource.commitSha}
              </TableCell>
              <TableCell className="text-muted-foreground text-xs whitespace-normal">
                {resource.upstreamLicense ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <LicenseBadge license={resource.upstreamLicense} />
                    {resource.upstreamCommitSha ? (
                      <code className="font-mono">
                        {resource.upstreamCommitSha}
                      </code>
                    ) : null}
                  </div>
                ) : (
                  '—'
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
