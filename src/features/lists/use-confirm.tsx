'use client'

import { useCallback, useState } from 'react'

import { Overlay } from '@/design-system/adaptive/overlay/overlay'

export type Confirmation = {
  title: string
  description: string
  submitLabel: string
  run: () => void
}

/**
 * Asks before a row's destructive action runs. Draw `dialog` once beside the
 * list; `ask` opens it.
 */
export function useConfirm() {
  const [asked, setAsked] = useState<Confirmation | null>(null)
  const [open, setOpen] = useState(false)
  const ask = useCallback((confirmation: Confirmation) => {
    setAsked(confirmation)
    setOpen(true)
  }, [])
  const dialog = (
    <Overlay
      id="list.confirm"
      intent="confirm"
      open={open}
      onOpenChange={setOpen}
      title={asked?.title ?? ''}
      description={asked?.description}
      submit={{
        label: asked?.submitLabel ?? '',
        destructive: true,
        onSelect: () => {
          setOpen(false)
          asked?.run()
        },
      }}
    />
  )
  return { ask, dialog }
}
