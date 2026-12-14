import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readLogTail } from './processes.js'

let directory: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), '876-log-tail-'))
})
afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe('Bounded worker log reads', () => {
  it('keeps recent lines without retaining a truncated prefix or overflowing the read', async () => {
    const path = join(directory, 'worker.log')
    await writeFile(
      path,
      `TOKEN=private-${'x'.repeat(20000)}\nworker did not recognize the model\n`
    )
    expect(await readLogTail(path)).toBe('worker did not recognize the model\n')
  })
  it('preserves a complete small file and returns empty for a missing or unframed overlong log', async () => {
    const path = join(directory, 'worker.log')
    expect(await readLogTail(path)).toBe('')
    await writeFile(path, 'message\n')
    expect(await readLogTail(path)).toBe('message\n')
    await writeFile(path, 'secret '.repeat(4000))
    expect(await readLogTail(path)).toBe('')
  })
})
