'use client'

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { XMarkIcon } from '@876/ui/icons'
import type { ReactNode } from 'react'
import { cn } from '@876/core/utils'

/**
 * Projects-native dialog over headless Base UI mechanics: centered white
 * surface, shared card radius, soft backdrop dimming, compact title and
 * bottom-right footer actions.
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
      <DialogPrimitive.Backdrop className="data-closed:animate-out data-closed:fade-out-0 data-open:animate-in data-open:fade-in-0 fixed inset-0 z-50 bg-black/30 backdrop-blur-sm duration-100" />
      <DialogPrimitive.Popup
        className={cn(
          'border-line bg-surface text-fg shadow-modal rounded-card p-card data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto border duration-100 outline-none sm:max-w-md',
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <DialogPrimitive.Close
            aria-label="Close"
            className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-fg/[0.06] absolute top-3.5 right-3.5 inline-flex size-7 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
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
  ...props
}: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1.5', className)} {...props} />
}

export function ProjectsDialogTitle({
  className,
  ...props
}: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      className={cn(
        'text-fg text-heading pr-7 leading-6 font-semibold',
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
      className={cn('text-fg-muted text-small', className)}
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
