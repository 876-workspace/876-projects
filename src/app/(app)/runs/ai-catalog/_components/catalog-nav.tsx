import Link from 'next/link'
import { cn } from '@/lib/utils'

export type CatalogSection = 'models' | 'harnesses' | 'providers' | 'plans'

const NAV_ITEMS: ReadonlyArray<{
  key: CatalogSection
  label: string
  href: string
}> = [
  { key: 'models', label: 'Models', href: '/runs/ai-catalog' },
  { key: 'harnesses', label: 'Harnesses', href: '/runs/ai-catalog/harnesses' },
  { key: 'providers', label: 'Providers', href: '/runs/ai-catalog/providers' },
  { key: 'plans', label: 'Plans', href: '/runs/ai-catalog/plans' },
]

export function CatalogNav({ active }: { active: CatalogSection }) {
  return (
    <nav
      aria-label="AI catalogue sections"
      className="border-line mb-5 flex flex-wrap items-center gap-1 border-b pb-2"
    >
      {NAV_ITEMS.map((item) => {
        const current = item.key === active
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'rounded-control px-3 py-1.5 text-sm font-medium transition-colors',
              current
                ? 'bg-filled text-fg'
                : 'text-fg-muted hover:text-fg hover:bg-hover'
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
