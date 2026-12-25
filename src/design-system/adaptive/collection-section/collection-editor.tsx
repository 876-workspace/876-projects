'use client'

import { useRef, useState, type ReactNode } from 'react'
import { Overlay } from '../overlay/overlay'

export interface CollectionEditorProps {
  id: string
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  onSave: () => void | Promise<void>
  children: ReactNode
}

export function CollectionEditor({
  id,
  open,
  onOpenChange,
  title,
  onSave,
  children,
}: CollectionEditorProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const saving = useRef(false)

  function changeOpen(next: boolean) {
    if (saving.current) return
    setError(null)
    onOpenChange(next)
  }

  async function save() {
    if (saving.current) return
    saving.current = true
    setPending(true)
    setError(null)
    try {
      await onSave()
      onOpenChange(false)
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Unable to save. Try again.'
      )
    } finally {
      saving.current = false
      setPending(false)
    }
  }

  return (
    <Overlay
      id={id}
      open={open}
      onOpenChange={changeOpen}
      title={title}
      intent="form"
      // Collection forms use bottom sheets on phones.
      presentationOverride={{ compact: 'sheet' }}
      submit={{ label: 'Save', pending, onSelect: save }}
    >
      {children}
      {error && (
        <p role="alert" className="text-small text-bad-fg mt-3">
          {error}
        </p>
      )}
    </Overlay>
  )
}
