'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'

import {
  subscribeToWorkerUpdate,
  type WorkerUpdate,
} from '@/components/ui/components/service-worker-registration'
import { toast } from '@/design-system/overlays/sonner'

export const UPDATE_TOAST_ID = 'console-update-available'

/** The toast: stays until Reload; asks to save first when a form is dirty. */
export function showUpdateToast({
  dirty,
  onReload,
}: {
  dirty: boolean
  onReload: () => void
}) {
  toast('Update available', {
    id: UPDATE_TOAST_ID,
    description: dirty ? 'Reload after saving.' : undefined,
    duration: Number.POSITIVE_INFINITY,
    dismissible: false,
    action: { label: 'Reload', onClick: onReload },
  })
}

function subscribeToDirtyForms(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange)
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['data-dirty'],
  })
  return () => observer.disconnect()
}

/** True while any Console form on the page has unsaved edits. */
export function hasDirtyForm(): boolean {
  return document.querySelector('[data-dirty="true"]') !== null
}

/**
 * Shows "Update available" when a new Console worker is waiting (the
 * `ServiceWorkerRegistration` in the root layout runs in `prompt` mode). The
 * toast stays until the user reloads. With a dirty form on the page it asks
 * the user to save first; Reload still works, and the unsaved-changes guard
 * asks before the page goes.
 */
export function UpdatePrompt() {
  const [update, setUpdate] = useState<WorkerUpdate | null>(null)
  const dirty = useSyncExternalStore(
    subscribeToDirtyForms,
    hasDirtyForm,
    () => false
  )

  useEffect(() => subscribeToWorkerUpdate(setUpdate), [])

  useEffect(() => {
    if (!update) {
      toast.dismiss(UPDATE_TOAST_ID)
      return
    }
    showUpdateToast({ dirty, onReload: () => update.apply() })
  }, [update, dirty])

  return null
}
