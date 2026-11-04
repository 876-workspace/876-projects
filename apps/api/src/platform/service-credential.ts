import { providers } from '../providers/index.js'

export function serviceCredential() {
  return providers.identity.serviceCredential()
}
