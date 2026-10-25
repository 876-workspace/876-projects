export class StreamLimitExceededError extends Error {
  constructor() {
    super('Response exceeds the permitted byte limit')
    this.name = 'StreamLimitExceededError'
  }
}

/** Enforce byte limits during download, including chunked or dishonest responses. */
export async function readBoundedStream(
  body: ReadableStream<Uint8Array> | null,
  byteLimit: number
): Promise<Buffer> {
  if (!body) throw new Error('Missing response body')
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) return Buffer.concat(chunks, size)
      size += chunk.value.byteLength
      if (size > byteLimit) {
        await reader.cancel()
        throw new StreamLimitExceededError()
      }
      chunks.push(chunk.value)
    }
  } finally {
    reader.releaseLock()
  }
}
