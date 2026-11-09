import { describe, expect, it } from 'vitest'

import { createFrameReader, daemonPaths, encodeFrame } from './protocol.js'

describe('daemon protocol framing', () => {
  it('reassembles frames split across chunks and skips blank lines', () => {
    const frames: string[] = []
    const read = createFrameReader((line) => frames.push(line))
    const first = encodeFrame({ id: '1', result: { a: 1 } })
    read(first.slice(0, 5))
    expect(frames).toEqual([])
    read(first.slice(5) + '\n' + encodeFrame({ id: '2', result: null }))
    expect(frames.map((line) => JSON.parse(line).id)).toEqual(['1', '2'])
  })

  it('keeps an unfinished frame until its newline arrives', () => {
    const frames: string[] = []
    const read = createFrameReader((line) => frames.push(line))
    read('{"id":"1"')
    expect(frames).toEqual([])
    read('}\n')
    expect(frames).toEqual(['{"id":"1"}'])
  })

  it('puts the runtime directory under ~/.876/daemon unless overridden', () => {
    expect(daemonPaths('/home/a').socket).toBe(
      '/home/a/.876/daemon/daemon.sock'
    )
    expect(
      daemonPaths('/home/a', { PROJECTS_DAEMON_DIR: '/tmp/d' }).journal
    ).toBe('/tmp/d/journal.jsonl')
  })
})
