import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

/**
 * The footer of a list page: paging controls and the record count.
 *
 * Render it as a direct child of the page column (`Page`), which fills the
 * height of `<main>`. From `md` up `mt-auto` drops it to the bottom of a short
 * list, and it sticks to the bottom of `<main>` (the only scroller) while a
 * long list scrolls behind it, so it paints its own surface. `<main>` trims
 * its bottom padding to the bar's 12px gap when a list footer is present, so
 * the bar floats the same distance from the window edge in both states. On a
 * phone it follows the rows.
 *
 * Its side inset matches the table's cell inset.
 */
export function ListFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="list-footer"
      data-console-ds=""
      className={cn(
        'mt-3 px-(--console-table-inset)',
        // From md: a rounded bar that floats at the bottom of the window, as
        // the floating sidebar does, with its own surface and edge.
        'md:bg-raised md:border-line md:sticky md:z-10 md:mt-auto md:rounded-(--console-radius-panel) md:border md:px-4 md:py-2.5',
        'md:shadow-[0_1px_2px_rgb(16_24_40/0.05),0_8px_24px_rgb(16_24_40/0.06)]',
        // The page column's bottom padding shrinks to match (components.css).
        'md:bottom-3',
        'print:static print:rounded-none print:border-0 print:bg-transparent print:shadow-none',
        className
      )}
      {...props}
    />
  )
}
