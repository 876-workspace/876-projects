import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  guidanceArtifactSchema,
  guidanceRevisionSchema,
} from '@876/projects/guidance'
import { guidanceBodyDigest } from '@876/projects/guidance/digest'

const bodySchema = z.object({
  artifact: guidanceArtifactSchema,
  revision: guidanceRevisionSchema,
})
type Body = z.infer<typeof bodySchema>

export async function readGuidanceCache(
  digest: string,
  directory = join(homedir(), '.876/cache/guidance')
): Promise<Body | null> {
  if (!/^sha256:[a-f0-9]{64}$/.test(digest)) return null
  try {
    const value = bodySchema.parse(
      JSON.parse(
        await readFile(join(directory, `${digest.slice(7)}.json`), 'utf8')
      )
    )
    return value.revision.checksum === digest &&
      guidanceBodyDigest(value.revision.bodyMarkdown) === digest
      ? value
      : null
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      console.error(
        '[876 Projects guidance] Ignoring an unreadable or invalid immutable cache entry.'
      )
    return null
  }
}
export async function writeGuidanceCache(
  body: Body,
  directory = join(homedir(), '.876/cache/guidance')
) {
  if (guidanceBodyDigest(body.revision.bodyMarkdown) !== body.revision.checksum)
    throw new Error('Guidance integrity violation')
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const target = join(directory, `${body.revision.checksum.slice(7)}.json`)
  const temporary = `${target}.${randomUUID()}.tmp`
  await writeFile(temporary, JSON.stringify(body), { mode: 0o600 })
  await rename(temporary, target)
}
