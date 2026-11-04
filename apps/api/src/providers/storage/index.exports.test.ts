import { describe, expect, it, vi } from 'vitest'

// Root `index.ts` imports `server-only` (Next.js guard). Test the public surface
// via the same modules index re-exports, without loading the server-only shim.
import { create876StorageClient } from './client.js'
import {
  appErrorSchema,
  storageClientErrorCodeSchema,
  storageErrorCodeSchema,
  storageErrorResponseSchema,
} from '@876/projects/shared/storage/types/common'
import {
  deletedFileSchema,
  fileAudienceSchema,
  fileCategorySchema,
  fileOwnerTypeSchema,
  fileReadUrlCreateParamsSchema,
  fileSchema,
  fileStatusSchema,
  readUrlSchema,
} from '@876/projects/shared/storage/types/files'
import { testCredential } from './test-credential.js'
import {
  uploadCreateParamsSchema,
  uploadHeadersSchema,
  uploadSessionSchema,
} from '@876/projects/shared/storage/types/uploads'

describe('@876/storage public module surface', () => {
  it('exports create876StorageClient factory', () => {
    expect(typeof create876StorageClient).toBe('function')
  })

  it('exports all required zod schemas', () => {
    const schemas = [
      appErrorSchema,
      deletedFileSchema,
      fileAudienceSchema,
      fileCategorySchema,
      fileOwnerTypeSchema,
      fileReadUrlCreateParamsSchema,
      fileSchema,
      fileStatusSchema,
      readUrlSchema,
      storageClientErrorCodeSchema,
      storageErrorCodeSchema,
      storageErrorResponseSchema,
      uploadCreateParamsSchema,
      uploadHeadersSchema,
      uploadSessionSchema,
    ]
    for (const schema of schemas) {
      expect(schema).toBeDefined()
      expect(typeof schema.safeParse).toBe('function')
    }
  })

  it('client surface exposes uploads, files, and resourceLinks namespaces', () => {
    const fetchMock = vi.fn<typeof fetch>()
    const client = create876StorageClient({
      baseUrl: 'https://example.test',
      credential: testCredential().credential,
      fetch: fetchMock,
    })
    expect(Object.keys(client).toSorted()).toEqual([
      'files',
      'resourceLinks',
      'uploads',
    ])
    expect(Object.keys(client.files).toSorted()).toEqual([
      'createReadUrl',
      'delete',
      'retrieve',
    ])
    expect(Object.keys(client.uploads).toSorted()).toEqual([
      'complete',
      'create',
    ])
  })
})
