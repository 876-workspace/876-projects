import { describe, expect, it } from 'vitest'

import { createFrameReader, encodeFrame } from './protocol.js'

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
})
