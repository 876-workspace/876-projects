import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readAgyOfferedModels } from './ping-models.js'

describe('agy offered models', () => {
  it('caches the first column per account for 24 hours and retries failures', async () => {
    const stateDir = await mkdtemp(join(tmpdir(), 'ping-models-'))
    try {
      const list = vi
        .fn()
        .mockResolvedValue('gemini-4-hydrogen-low\tHydrogen\n')
      const options = { stateDir, accountRef: 'agy2', list, now: 1000 }
      expect(await readAgyOfferedModels(options)).toEqual([
        'gemini-4-hydrogen-low',
      ])
      expect(await readAgyOfferedModels(options)).toEqual([
        'gemini-4-hydrogen-low',
      ])
      expect(list).toHaveBeenCalledTimes(1)
      await readAgyOfferedModels({ ...options, accountRef: 'agy3' })
      expect(list).toHaveBeenCalledTimes(2)
      list.mockRejectedValueOnce(new Error('unavailable'))
      expect(
        await readAgyOfferedModels({ ...options, now: 1000 + 86400000 })
      ).toBeNull()
      expect(
        await readAgyOfferedModels({ ...options, now: 1000 + 86400000 })
      ).toEqual(['gemini-4-hydrogen-low'])
    } finally {
      await rm(stateDir, { recursive: true, force: true })
    }
  })
})
