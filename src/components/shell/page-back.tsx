import Link from 'next/link'

import { ChevronLeft } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

/**
 * The phone's round back button (Console D05): translucent, fixed at the top
 * left in the bar zone above the large title. Phones only. When a page renders
 * `PageBack`, CSS hides the shell's default `context-back` button.
 */
export function PageBack({
  href,
  label,
  className,
}: {
  href: string
  label: string
  className?: string
}) {
  return (
    <Link
      href={href}
      aria-label={`Back to ${label}`}
      data-slot="page-back"
      className={cn(
        'projects-phone-back focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-2 sm:hidden',
        className
      )}
    >
      <ChevronLeft aria-hidden="true" className="size-5" />
    </Link>
  )
}
