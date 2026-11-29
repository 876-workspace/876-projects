import type { DocumentRegisterEntry } from '../../db/generated/prisma/client.js'
export function serializeDocumentEntry(row: DocumentRegisterEntry) {
  return { object: 'projects.document-register-entry' as const, ...row, createdAt: Number(row.createdAt), updatedAt: Number(row.updatedAt) }
}
