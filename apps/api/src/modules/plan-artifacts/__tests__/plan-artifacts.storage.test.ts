import { describe, expect, it, vi } from 'vitest'
import { PLAN_ARTIFACT_MAX_SOURCE_BYTES } from '@876/projects/contracts'
import { StreamLimitExceededError } from '../../../platform/read-bounded-stream.js'
import { createArtifactStorage } from '../plan-artifacts.storage.js'

describe('artifact source downloads', () => {
  it('reads bounded bytes without changing their content', async () => {
    const bytes = '<script>const x = 1</script>'
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(bytes))
    expect(
      await createArtifactStorage(fetcher).fetchBytes(
        'https://storage.test/source'
      )
    ).toEqual(Buffer.from(bytes))
    expect(fetcher).toHaveBeenCalledWith('https://storage.test/source', {
      signal: expect.any(AbortSignal),
    })
  })

  it('cancels a source exceeding the limit despite a false Content-Length', async () => {
    const cancel = vi.fn()
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(PLAN_ARTIFACT_MAX_SOURCE_BYTES))
      },
      cancel,
    })
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(body, { headers: { 'content-length': '1' } })
      )
    await expect(
      createArtifactStorage(fetcher).fetchBytes('https://storage.test/source')
    ).rejects.toBeInstanceOf(StreamLimitExceededError)
    expect(cancel).toHaveBeenCalledOnce()
  })
})
