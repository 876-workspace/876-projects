import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const sonner = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn() }),
}))
vi.mock('@/design-system/overlays/sonner', () => sonner)

const worker = vi.hoisted(() => ({
  listener: null as null | ((update: { apply: () => void } | null) => void),
}))
vi.mock('@/components/ui/components/service-worker-registration', () => ({
  subscribeToWorkerUpdate: (
    listener: (update: { apply: () => void } | null) => void
  ) => {
    worker.listener = listener
    return () => {
      worker.listener = null
    }
  },
}))

import { act } from 'react'
import { UpdatePrompt } from './update-prompt'

afterEach(() => {
  cleanup()
  sonner.toast.mockReset()
  document.body.innerHTML = ''
})

describe('UpdatePrompt', () => {
  it('shows a lasting Update available toast whose Reload applies the update', () => {
    // ARRANGE
    const apply = vi.fn()
    render(<UpdatePrompt />)

    // ACT
    act(() => worker.listener?.({ apply }))
    const [title, options] = sonner.toast.mock.calls.at(-1) ?? []
    options.action.onClick()

    // ASSERT
    expect(title).toBe('Update available')
    expect(options.duration).toBe(Number.POSITIVE_INFINITY)
    expect(options.description).toBeUndefined()
    expect(apply).toHaveBeenCalledTimes(1)

    // AFTER
  })

  it('asks to reload after saving when a form has unsaved edits', () => {
    // ARRANGE
    const form = document.createElement('form')
    form.setAttribute('data-dirty', 'true')
    document.body.append(form)
    render(<UpdatePrompt />)

    // ACT
    act(() => worker.listener?.({ apply: vi.fn() }))

    // ASSERT
    expect(sonner.toast.mock.calls.at(-1)?.[1].description).toBe(
      'Reload after saving.'
    )

    // AFTER
  })
})
