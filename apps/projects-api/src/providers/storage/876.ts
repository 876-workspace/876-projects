import type { StorageProvider } from './types.js'
import { create876StorageServiceClient } from '@876/storage/service'
import { serviceCredential } from '../../platform/service-credential.js'
export const storage876: StorageProvider = {
  createClient: () =>
    create876StorageServiceClient({
      baseUrl: process.env.STORAGE_API_URL,
      credential: serviceCredential(),
    }),
}
