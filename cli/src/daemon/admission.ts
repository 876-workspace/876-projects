import { readFile } from 'node:fs/promises'
import { freemem } from 'node:os'

export const DEFAULT_MIN_MEMORY_MB = 1500
export const ADMISSION_RECHECK_MS = 15_000

/** `MemAvailable` in MB from `/proc/meminfo`, else free memory. */
export async function availableMemoryMb(
  readMeminfo: () => Promise<string> = () => readFile('/proc/meminfo', 'utf8')
): Promise<number> {
  try {
    const kb = /^MemAvailable:\s+(\d+) kB/m.exec(await readMeminfo())?.[1]
    if (kb) return Math.floor(Number(kb) / 1024)
  } catch {
    /* Not Linux: fall back below. */
  }
  return Math.floor(freemem() / 1024 / 1024)
}

export type Admission = { admit: true } | { admit: false; reason: string }

/** A queued launch starts once memory allows and every `after` has finished. */
export function decideAdmission(input: {
  minMemoryMb: number
  availableMb: number
  after: readonly string[]
  isTerminal: (executionId: string) => boolean
}): Admission {
  const waiting = input.after.filter((id) => !input.isTerminal(id))
  if (waiting.length > 0)
    return { admit: false, reason: `waiting for ${waiting.join(', ')}` }
  if (input.availableMb < input.minMemoryMb)
    return {
      admit: false,
      reason: `${input.availableMb} MB available, ${input.minMemoryMb} MB required`,
    }
  return { admit: true }
}
