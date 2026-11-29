import { providers } from '../../providers/index.js'

export const SOURCE_APP_ID = '876-projects'

export function storage() {
  return providers.storage.createClient()
}
