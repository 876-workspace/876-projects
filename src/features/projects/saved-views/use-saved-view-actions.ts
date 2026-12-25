'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import type {
  CreateSavedViewInput,
  SavedView,
} from '@876/projects/contracts'

import { request } from '@/lib/client/request'

type SavedViewPayload = Omit<CreateSavedViewInput, 'name'>

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Owns the saved-view create, rename, visibility, reorder and delete requests
 * shared by the Projects portfolio, Project issues and workspace Issues lists.
 */
export function useSavedViewActions({
  payload,
  activeViewId,
  onCreated,
  onDeleted,
  validateCreate,
}: {
  payload: SavedViewPayload
  activeViewId?: string
  onCreated?: (view: Pick<SavedView, 'id' | 'name'>) => void
  onDeleted?: (viewId: string) => void
  validateCreate?: () => string | null
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newViewName, setNewViewName] = useState('')
  const [newViewVisibility, setNewViewVisibility] = useState<
    'personal' | 'shared'
  >('personal')
  const [editingViewId, setEditingViewId] = useState<string | null>(null)
  const [renamedTitle, setRenamedTitle] = useState('')
  const [deleteViewId, setDeleteViewId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  function startCreate(name = '') {
    setError(null)
    setCreateError(null)
    setNewViewName(name)
    setNewViewVisibility('personal')
    setCreating(true)
  }

  function cancelCreate() {
    setCreateError(null)
    setCreating(false)
  }

  function startRename(view: Pick<SavedView, 'id' | 'name'>) {
    setError(null)
    setRenamedTitle(view.name)
    setEditingViewId(view.id)
  }

  function cancelRename() {
    setEditingViewId(null)
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newViewName.trim()
    if (!name || busy) return false
    const validationError = validateCreate?.()
    if (validationError) {
      setCreateError(validationError)
      return false
    }
    setBusy(true)
    setError(null)
    setCreateError(null)
    try {
      const result = await request<Pick<SavedView, 'id' | 'name'>>(
        '/api/saved-views',
        {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            name,
            visibility: newViewVisibility,
          } satisfies CreateSavedViewInput),
        }
      )
      if (result.error) {
        setCreateError(result.error.message)
        return false
      }
      if (!result.data?.id) {
        setCreateError('The new view could not be opened.')
        return false
      }
      if (onCreated) onCreated(result.data)
      else router.push(`/issues?view=${encodeURIComponent(result.data.id)}`)
      router.refresh()
      return true
    } catch (error) {
      setCreateError(errorMessage(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleRename(viewId = editingViewId) {
    const name = renamedTitle.trim()
    if (!viewId || !name || busy) return false
    setBusy(true)
    setError(null)
    try {
      const result = await request<SavedView>(
        `/api/saved-views/${encodeURIComponent(viewId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ name }),
        }
      )
      if (result.error) {
        setError(result.error.message)
        return false
      }
      setEditingViewId(null)
      router.refresh()
      return true
    } catch (error) {
      setError(errorMessage(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleToggleVisibility(view: Pick<SavedView, 'id' | 'visibility'>) {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      const visibility = view.visibility === 'shared' ? 'personal' : 'shared'
      const result = await request<SavedView>(
        `/api/saved-views/${encodeURIComponent(view.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ visibility }),
        }
      )
      if (result.error) {
        setError(result.error.message)
        return false
      }
      router.refresh()
      return true
    } catch (error) {
      setError(errorMessage(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleReorder(viewId: string, position: number) {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      const result = await request<SavedView>(
        `/api/saved-views/${encodeURIComponent(viewId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ position }),
        }
      )
      if (result.error) {
        setError(result.error.message)
        return false
      }
      router.refresh()
      return true
    } catch (error) {
      setError(errorMessage(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(viewId = deleteViewId ?? activeViewId) {
    if (!viewId || deleting) return false
    setDeleting(true)
    setError(null)
    try {
      const result = await request<Pick<SavedView, 'id'>>(
        `/api/saved-views/${encodeURIComponent(viewId)}`,
        { method: 'DELETE' }
      )
      if (result.error) {
        setError(result.error.message)
        return false
      }
      if (onDeleted) onDeleted(viewId)
      else if (activeViewId === viewId) router.push('/issues')
      router.refresh()
      return true
    } catch (error) {
      setError(errorMessage(error))
      return false
    } finally {
      setDeleting(false)
    }
  }

  return {
    busy,
    error,
    createError,
    creating,
    newViewName,
    setNewViewName,
    newViewVisibility,
    setNewViewVisibility,
    startCreate,
    cancelCreate,
    handleCreate,
    editingViewId,
    renamedTitle,
    setRenamedTitle,
    startRename,
    cancelRename,
    handleRename,
    handleToggleVisibility,
    handleReorder,
    deleteViewId,
    setDeleteViewId,
    deleting,
    handleDelete,
  }
}
