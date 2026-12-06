import Link from 'next/link'
import { Badge } from '@/design-system/primitives/badge'
import { cn } from '@/lib/utils'

export type CatalogSection =
  | 'models'
  | 'harnesses'
  | 'providers'
  | 'plans'
  | 'review'
  | 'admin'

const BASE_NAV_ITEMS: ReadonlyArray<{
  key: CatalogSection
  label: string
  href: string
}> = [
  { key: 'models', label: 'Models', href: '/runs/ai-catalog' },
  { key: 'harnesses', label: 'Harnesses', href: '/runs/ai-catalog/harnesses' },
  { key: 'providers', label: 'Providers', href: '/runs/ai-catalog/providers' },
  { key: 'plans', label: 'Plans', href: '/runs/ai-catalog/plans' },
]

export function CatalogNav({
  active,
  unresolvedCount,
  canReview = false,
  canAdmin = false,
}: {
  active: CatalogSection
  unresolvedCount?: number
  canReview?: boolean
  canAdmin?: boolean
}) {
  const items = [
    ...BASE_NAV_ITEMS,
    ...(canReview || active === 'review'
      ? [
          {
            key: 'review' as const,
            label: 'Review',
            href: '/runs/ai-catalog/review',
          },
        ]
      : []),
    ...(canAdmin || active === 'admin'
      ? [
          {
            key: 'admin' as const,
            label: 'Administration',
            href: '/runs/ai-catalog/admin',
          },
        ]
      : []),
  ]

  return (
    <nav
      aria-label="AI catalogue sections"
      className="border-line mb-5 flex flex-wrap items-center gap-1 border-b pb-2"
    >
      {items.map((item) => {
        const current = item.key === active
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'rounded-control inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium transition-colors',
              current
                ? 'bg-filled text-fg'
                : 'text-fg-muted hover:text-fg hover:bg-hover'
            )}
          >
            <span>{item.label}</span>
            {item.key === 'review' &&
            typeof unresolvedCount === 'number' &&
            unresolvedCount > 0 ? (
              <Badge tone="amber" data-testid="unresolved-observations-badge">
                {unresolvedCount}
              </Badge>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}
