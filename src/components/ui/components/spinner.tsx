import { forwardRef } from 'react'

import { cn } from '../lib/utils.js'

/**
 * The ring itself, as a bare SVG, for a slot that takes an icon component.
 * Everywhere else use `Spinner`.
 */
const SpinnerRing = forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  function SpinnerRing({ className, ...props }, ref) {
    return (
      <svg
        ref={ref}
        data-slot="spinner-ring"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        className={cn(
          'animate-ring motion-reduce:animate-ring-fade',
          className
        )}
        {...props}
      >
        <circle cx="8" cy="8" r="6.25" opacity=".25" />
        <path d="M8 1.75A6.25 6.25 0 0 1 14.25 8" strokeLinecap="round" />
      </svg>
    )
  }
)

/**
 * The one loading ring: a faint circle and a turning quarter arc in the text
 * colour. Size it with `className`. Pass `decorative` when text beside it, or
 * the control around it, already says what is happening.
 */
function Spinner({
  className,
  decorative = false,
  ...props
}: React.ComponentProps<'span'> & { decorative?: boolean }) {
  return (
    <span
      data-slot="spinner"
      {...(decorative
        ? { 'aria-hidden': true }
        : { role: 'status', 'aria-label': 'Loading' })}
      className={cn('inline-flex size-4 shrink-0', className)}
      {...props}
    >
      <SpinnerRing aria-hidden="true" className="size-full" />
    </span>
  )
}

export { Spinner, SpinnerRing }
