'use client'

import { Drawer as DrawerPrimitive } from '@base-ui/react/drawer'

import { XIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

/**
 * The phone's bottom sheet (Console D05): rounded top, a grabber, a round
 * close button, and swipe down to dismiss. Built on Base UI's Drawer, which
 * owns swipe gestures and touch scroll locking. `full` opens it to the top
 * safe area, as the account sheet does.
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
        className="bg-scrim fixed inset-0 z-50 transition-opacity duration-300 data-ending-style:opacity-0 data-starting-style:opacity-0"
      />
      <DrawerPrimitive.Viewport className="fixed inset-0 z-50 flex items-end justify-center">
        <DrawerPrimitive.Popup
          data-slot="bottom-sheet-content"
          data-full={full || undefined}
          className={cn(
            'ds-bottom-sheet rounded-t-modal bg-frame text-fg text-body shadow-modal relative flex w-full flex-col overflow-y-auto overscroll-contain outline-none',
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
                'bg-secondary text-fg-muted rounded-pill focus-visible:outline-info absolute top-3.5 right-3.5 z-10 flex size-11 items-center justify-center outline-none focus-visible:outline-2 focus-visible:outline-offset-2 [&_svg]:size-4',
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
}
