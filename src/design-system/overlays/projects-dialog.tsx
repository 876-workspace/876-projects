'use client'

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { XMarkIcon } from '@/components/ui/icons'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Projects-native dialog over headless Base UI mechanics: centered white
 * surface, 20px radius, a 25% scrim (no blur), a round outlined close
 * button, and bottom-right footer actions — the reference's pricing review.
 */
export function ProjectsDialog(props: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root {...props} />
}

export function ProjectsDialogTrigger(props: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger {...props} />
}

export function ProjectsDialogClose(props: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close {...props} />
}

export function ProjectsDialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  children: ReactNode
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="bg-overlay data-closed:animate-out data-closed:fade-out-0 data-open:animate-in data-open:fade-in-0 fixed inset-0 z-50 duration-100" />
      <DialogPrimitive.Popup
        className={cn(
          'bg-surface text-fg shadow-modal rounded-card p-card data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto duration-100 outline-none sm:max-w-[440px]',
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <DialogPrimitive.Close
            aria-label="Close"
            className="focus-visible:outline-info border-line text-fg-body hover:text-fg hover:border-line-strong bg-surface absolute top-4 right-4 inline-flex size-8 cursor-pointer items-center justify-center rounded-full border focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <XMarkIcon aria-hidden="true" className="size-4" />
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  )
}

export function ProjectsDialogHeader({
  className,
  icon,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  /** Optional leading glyph, set in a round neutral tile. */
  icon?: ReactNode
}) {
  if (!icon)
    return (
      <div className={cn('flex flex-col gap-1', className)} {...props}>
        {children}
      </div>
    )
  return (
    <div className={cn('flex items-start gap-3', className)} {...props}>
      <span
        aria-hidden="true"
        className="bg-secondary text-fg-body flex size-10 shrink-0 items-center justify-center rounded-full [&_svg]:size-[18px]"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-1 pt-0.5">{children}</div>
    </div>
  )
}

export function ProjectsDialogTitle({
  className,
  ...props
}: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      className={cn(
        'text-fg text-heading pr-10 leading-6 font-medium',
        className
      )}
      {...props}
    />
  )
}

export function ProjectsDialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      className={cn('text-fg-subtle text-caption pr-10', className)}
      {...props}
    />
  )
}

export function ProjectsDialogFooter({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-row justify-end gap-2', className)}
      {...props}
    />
  )
}
