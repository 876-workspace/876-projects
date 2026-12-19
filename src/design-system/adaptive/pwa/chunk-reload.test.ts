import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  CHUNK_RELOAD_KEY,
  isChunkLoadError,
  reloadOnceForChunkError,
} from './chunk-reload'

afterEach(() => {
  window.sessionStorage.clear()
})

describe('chunk-load recovery', () => {
  it('recognises missing chunks and failed dynamic imports', () => {
    const named = Object.assign(new Error('boom'), { name: 'ChunkLoadError' })
    expect(isChunkLoadError(named)).toBe(true)
    expect(isChunkLoadError(new Error('Loading chunk 4521 failed.'))).toBe(true)
    expect(
      isChunkLoadError(
        new TypeError('Failed to fetch dynamically imported module: /x.js')
      )
    ).toBe(true)
    expect(isChunkLoadError(new Error('Request failed with 500'))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })

  it('reloads once per build', () => {
    // ARRANGE
    const reload = vi.fn()
    const error = new Error('Loading chunk 12 failed.')

    // ACT
    const first = reloadOnceForChunkError(error, 'build-a', reload)
    const second = reloadOnceForChunkError(error, 'build-a', reload)
    const nextDeploy = reloadOnceForChunkError(error, 'build-b', reload)

    // ASSERT
    expect([first, second, nextDeploy]).toEqual([true, false, true])
    expect(reload).toHaveBeenCalledTimes(2)
    expect(window.sessionStorage.getItem(CHUNK_RELOAD_KEY)).toBe('build-b')

    // AFTER
  })

  it('leaves other errors to the error page', () => {
    const reload = vi.fn()
    expect(reloadOnceForChunkError(new Error('nope'), 'b', reload)).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })
})
