import { z } from 'zod'

// Telemetry/adapter annotations only. Query-critical identity is normalized;
// transcript bodies and tool logs belong outside execution metadata.
export const executionMetadataSchema = z
  .record(z.string(), z.unknown())
  .superRefine((value, ctx) => {
    const visit = (entry: unknown, depth: number): boolean => {
      if (depth > 6) return false
      return (
        entry === null ||
        typeof entry === 'string' ||
        typeof entry === 'boolean' ||
        (typeof entry === 'number' && Number.isFinite(entry)) ||
        (typeof entry === 'object' &&
          Object.values(entry).every((child) => visit(child, depth + 1)))
      )
    }
    if (!visit(value, 0)) {
      ctx.addIssue({
        code: 'custom',
        message:
          'Execution metadata must be JSON with at most six nested levels.',
      })
      return
    }
    if (new TextEncoder().encode(JSON.stringify(value)).length > 16384)
      ctx.addIssue({
        code: 'custom',
        message: 'Execution metadata must be at most 16 KiB.',
      })
    const hasCapture = (entry: unknown): boolean =>
      entry !== null &&
      typeof entry === 'object' &&
      Object.entries(entry).some(
        ([key, child]) =>
          [
            'transcript',
            'transcriptbody',
            'transcriptmarkdown',
            'rawtranscript',
            'toollogs',
          ].includes(key.replace(/[_-]/g, '').toLowerCase()) ||
          hasCapture(child)
      )
    if (hasCapture(value))
      ctx.addIssue({
        code: 'custom',
        message:
          'Execution metadata cannot contain transcript bodies or tool logs.',
      })
  })
