/** Tool annotations of the record operations, by what they do. */
export const READS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

export const CREATES = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const

export const UPDATES = { ...CREATES, idempotentHint: true } as const

export const DELETES = { ...CREATES, destructiveHint: true } as const
