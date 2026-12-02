'use client'

import * as React from 'react'
import { Dialog as SheetPrimitive } from '@base-ui/react/dialog'
import { Drawer as DrawerPrimitive } from '@base-ui/react/drawer'

import { cn } from '@/lib/utils'
import { XIcon } from '@/components/ui/icons'
import { Button } from '@/design-system/primitives/button'

type SheetSide = 'top' | 'right' | 'bottom' | 'left'

// `right` is the default and adapts: a bottom sheet on phones, a right panel
// from md. `bottom` stays a bottom sheet at every width. `top` and `left`
// keep their edge.
const sideClass: Record<SheetSide, string> = {
  right:
    'inset-x-0 bottom-0 max-h-[calc(100dvh-1rem)] rounded-t-modal border-t data-ending-style:translate-y-full data-starting-style:translate-y-full md:inset-x-auto md:inset-y-0 md:right-0 md:h-full md:max-h-none md:w-full md:max-w-md md:rounded-t-none md:rounded-l-modal md:border-t-0 md:border-l md:data-ending-style:translate-x-10 md:data-ending-style:translate-y-0 md:data-starting-style:translate-x-10 md:data-starting-style:translate-y-0',
  bottom:
    'inset-x-0 bottom-0 max-h-[calc(100dvh-1rem)] rounded-t-modal border-t data-ending-style:translate-y-full data-starting-style:translate-y-full',
  left: 'inset-y-0 left-0 h-full w-3/4 max-w-md rounded-r-modal border-r data-ending-style:-translate-x-10 data-starting-style:-translate-x-10',
  top: 'inset-x-0 top-0 max-h-[calc(100dvh-1rem)] rounded-b-modal border-b data-ending-style:-translate-y-10 data-starting-style:-translate-y-10',
}

const grabberClass: Partial<Record<SheetSide, string>> = {
  right: 'md:hidden',
  bottom: '',
}

function Sheet({ ...props }: SheetPrimitive.Root.Props) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      data-console-ds=""
      className={cn(
        'bg-scrim fixed inset-0 z-50 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0',
        className
      )}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  side = 'right',
  showCloseButton = true,
  overlayClassName,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: SheetSide
  showCloseButton?: boolean
  overlayClassName?: string
}) {
  const grabber = grabberClass[side]
  return (
    <SheetPortal>
      <SheetOverlay className={overlayClassName} />
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-console-ds=""
        data-side={side}
        className={cn(
          'bg-raised text-fg text-body shadow-modal border-line fixed z-50 flex flex-col gap-4 overflow-y-auto bg-clip-padding pb-[env(safe-area-inset-bottom)] transition duration-200 ease-in-out outline-none data-ending-style:opacity-0 data-starting-style:opacity-0',
          sideClass[side],
          className
        )}
        {...props}
      >
        {grabber !== undefined && (
          <span
            data-slot="sheet-grabber"
            aria-hidden="true"
            className={cn(
              'bg-line-strong rounded-pill pointer-events-none absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2',
              grabber
            )}
          />
        )}
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            render={
              <Button
                variant="outline"
                size="icon-sm"
                className="rounded-pill absolute top-4 right-4"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      data-console-ds=""
      className={cn('flex flex-col gap-0.5 p-5 pr-14', className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      data-console-ds=""
      className={cn('mt-auto flex flex-col gap-2 p-5', className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      data-console-ds=""
      className={cn('text-heading text-fg', className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      data-console-ds=""
      className={cn('text-small text-fg-muted', className)}
      {...props}
    />
  )
}

/**
 * The phone's bottom sheet (D05): rounded top, a grabber, a round close
 * button, and swipe down to dismiss. Built on Base UI's Drawer, which owns the
 * swipe and touch scroll locking; `Sheet` stays the plain dialog for side
 * panels. `full` opens it to the top safe area, as the account sheet does.
 */
function BottomSheet({ ...props }: DrawerPrimitive.Root.Props) {
  return <DrawerPrimitive.Root data-slot="bottom-sheet" {...props} />
}

function BottomSheetTrigger({ ...props }: DrawerPrimitive.Trigger.Props) {
  return <DrawerPrimitive.Trigger data-slot="bottom-sheet-trigger" {...props} />
}

function BottomSheetClose({ ...props }: DrawerPrimitive.Close.Props) {
  return <DrawerPrimitive.Close data-slot="bottom-sheet-close" {...props} />
}

function BottomSheetContent({
  className,
  children,
  full = false,
  showCloseButton = true,
  closeClassName,
  ...props
}: DrawerPrimitive.Popup.Props & {
  full?: boolean
  showCloseButton?: boolean
  closeClassName?: string
}) {
  return (
    <DrawerPrimitive.Portal>
      <DrawerPrimitive.Backdrop
        data-slot="sheet-overlay"
        data-console-ds=""
        className="bg-scrim fixed inset-0 z-50 transition-opacity duration-300 data-ending-style:opacity-0 data-starting-style:opacity-0"
      />
      <DrawerPrimitive.Viewport className="fixed inset-0 z-50 flex items-end justify-center">
        <DrawerPrimitive.Popup
          data-slot="bottom-sheet-content"
          data-console-ds=""
          data-full={full || undefined}
          className={cn(
            'ds-bottom-sheet bg-frame text-fg text-body shadow-modal rounded-t-modal relative flex w-full flex-col overflow-y-auto overscroll-contain outline-none',
            full
              ? 'h-[calc(100dvh-env(safe-area-inset-top,0px)-12px)]'
              : 'max-h-[calc(100dvh-env(safe-area-inset-top,0px)-12px)]',
            className
          )}
          {...props}
        >
          <span
            data-slot="sheet-grabber"
            aria-hidden="true"
            className="bg-line-strong rounded-pill pointer-events-none absolute top-2 left-1/2 z-10 h-1 w-10 -translate-x-1/2"
          />
          {children}
          {showCloseButton ? (
            <DrawerPrimitive.Close
              data-slot="sheet-close"
              aria-label="Close"
              className={cn(
                'bg-filled text-fg-muted rounded-pill absolute top-4 right-4 z-10 flex size-9 items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) [&_svg]:size-4',
                closeClassName
              )}
            >
              <XIcon aria-hidden="true" />
            </DrawerPrimitive.Close>
          ) : null}
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPrimitive.Portal>
  )
}

function BottomSheetTitle({
  className,
  ...props
}: DrawerPrimitive.Title.Props) {
  return (
    <DrawerPrimitive.Title
      data-slot="sheet-title"
      data-console-ds=""
      className={cn('text-heading text-fg', className)}
      {...props}
    />
  )
}

function BottomSheetDescription({
  className,
  ...props
}: DrawerPrimitive.Description.Props) {
  return (
    <DrawerPrimitive.Description
      data-slot="sheet-description"
      data-console-ds=""
      className={cn('text-small text-fg-muted', className)}
      {...props}
    />
  )
}

export {
  BottomSheet,
  BottomSheetTrigger,
  BottomSheetClose,
  BottomSheetContent,
  BottomSheetTitle,
  BottomSheetDescription,
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
