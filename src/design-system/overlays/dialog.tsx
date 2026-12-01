'use client'

import * as React from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'

import { cn } from '@/lib/utils'
import { XIcon } from '@/components/ui/icons'
import { Button } from '@/design-system/primitives/button'

/** Tone of the round icon tile in a dialog header. */
type DialogIconTone = 'neutral' | 'warning' | 'positive' | 'negative' | 'info'

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      data-console-ds=""
      className={cn(
        'data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 bg-scrim fixed inset-0 isolate z-50 duration-100',
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        data-console-ds=""
        className={cn(
          // Phone: a sheet seated on the bottom edge. md and up: centred.
          'bg-raised text-fg text-body shadow-modal data-open:animate-in data-closed:animate-out data-open:fade-in-0 data-closed:fade-out-0 max-md:data-open:slide-in-from-bottom-8 max-md:data-closed:slide-out-to-bottom-8 md:data-open:zoom-in-95 md:data-closed:zoom-out-95 rounded-t-modal md:rounded-modal fixed inset-x-0 bottom-0 z-50 grid max-h-[calc(100dvh-1rem)] w-full gap-5 overflow-y-auto p-(--console-modal-pad) pb-[max(var(--console-modal-pad),env(safe-area-inset-bottom))] duration-100 outline-none md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:max-h-[calc(100dvh-4rem)] md:max-w-(--console-modal-width) md:-translate-x-1/2 md:-translate-y-1/2 md:pb-(--console-modal-pad)',
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="outline"
                size="icon-sm"
                className="rounded-pill absolute top-7 right-6"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({
  className,
  icon,
  iconTone = 'neutral',
  children,
  ...props
}: React.ComponentProps<'div'> & {
  /** Renders a 40px round tile beside the title and description. */
  icon?: React.ReactNode
  iconTone?: DialogIconTone
}) {
  return (
    <div
      data-slot="dialog-header"
      data-console-ds=""
      className={cn(
        'flex gap-3 pr-11',
        icon ? 'items-center' : 'items-start',
        className
      )}
      {...props}
    >
      {icon ? (
        <span
          data-slot="dialog-header-icon"
          data-tone={iconTone}
          className="rounded-pill grid size-10 shrink-0 place-items-center border border-(--tone-line) bg-(--tone-soft) text-(--tone-fg) [&_svg]:size-5"
        >
          {icon}
        </span>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">{children}</div>
    </div>
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      data-console-ds=""
      className={cn(
        'flex flex-col-reverse gap-2 md:flex-row md:justify-end',
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="secondary" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      data-console-ds=""
      className={cn('text-heading text-fg', className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      data-console-ds=""
      className={cn(
        'text-small text-fg-muted *:[a]:text-accent-fg *:[a]:underline-offset-3 *:[a]:hover:underline',
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
