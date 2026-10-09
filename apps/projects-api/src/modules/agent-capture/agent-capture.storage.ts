import { create876StorageServiceClient } from '@876/storage/service'
import { serviceCredential } from '../../platform/service-credential.js'

export const SOURCE_APP_ID = '876-projects'

export function storage() {
  return create876StorageServiceClient({
    baseUrl: process.env.STORAGE_API_URL,
    credential: serviceCredential(),
  })
}
