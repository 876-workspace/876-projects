// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

async function freshInstance() {
  vi.resetModules()
  return import('./worker-timing.js')
}

beforeEach(() => vi.resetModules())

describe('worker timing', () => {
  it('says cold for the first request and counts the warm ones', async () => {
    const { workerTiming } = await freshInstance()

    expect(workerTiming()).toBe('worker;desc="cold"')
    expect(workerTiming()).toBe('worker;desc="warm-2"')
    expect(workerTiming()).toBe('worker;desc="warm-3"')
  })

  it('counts a request when it arrives, not when it is answered', async () => {
    const { withWorkerTiming } = await freshInstance()
    let answer: (response: Response) => void = () => {}

    const first = withWorkerTiming(
      () => new Promise<Response>((resolve) => (answer = resolve))
    )
    const second = await withWorkerTiming(() => new Response('b'))
    answer(new Response('a'))

    expect((await first).headers.get('Server-Timing')).toBe(
      'worker;desc="cold"'
    )
    expect(second.headers.get('Server-Timing')).toBe('worker;desc="warm-2"')
  })

  it('adds the header to an immutable response', async () => {
    const { withWorkerTiming } = await freshInstance()
    const redirect = Response.redirect('https://example.test/login', 307)
    expect(() => redirect.headers.append('x', 'y')).toThrow()

    const response = await withWorkerTiming(() => redirect)

    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('https://example.test/login')
    expect(response.headers.get('Server-Timing')).toBe('worker;desc="cold"')
  })

  it('keeps a header the page already set', async () => {
    const { withWorkerTiming } = await freshInstance()

    const response = await withWorkerTiming(
      () => new Response('', { headers: { 'Server-Timing': 'db;dur=3' } })
    )

    expect(response.headers.get('Server-Timing')).toBe(
      'db;dur=3, worker;desc="cold"'
    )
  })

  it('passes the body on while it is still streaming', async () => {
    const { withWorkerTiming } = await freshInstance()
    let stream!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        stream = controller
      },
    })

    const response = await withWorkerTiming(() => new Response(body))
    stream.enqueue(new TextEncoder().encode('later'))
    stream.close()

    await expect(response.text()).resolves.toBe('later')
  })

  it('returns a protocol upgrade as it came', async () => {
    const { withWorkerTiming } = await freshInstance()
    // `new Response` cannot make a 101; only the Workers runtime does.
    const upgrade = { status: 101, headers: new Headers() } as Response

    await expect(withWorkerTiming(() => upgrade)).resolves.toBe(upgrade)
    expect(upgrade.headers.get('Server-Timing')).toBeNull()
  })
})
