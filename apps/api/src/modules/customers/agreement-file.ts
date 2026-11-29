import { getError } from './kernel/errors.js'
import { buildCustomerAppFileCaller, retrieveCustomerStorageFile, CUSTOMER_UPLOAD_ROUTES, type CustomersStorage } from './storage.js'

export async function readAgreementFile(storage: CustomersStorage | undefined, org: string, actor: string, fileId: string) {
  const caller = buildCustomerAppFileCaller(actor)
  if (caller.error) return caller
  const file = await retrieveCustomerStorageFile(storage, { fileId, caller: caller.data, audience: 'client', routeKey: CUSTOMER_UPLOAD_ROUTES.agreement })
  if (file.error) return file
  if (file.data.id !== fileId || file.data.owner_type !== 'organization' || file.data.owner_id !== org || file.data.status !== 'ready' || file.data.purpose !== 'projects_customer_agreement' || file.data.audience !== 'app' || file.data.content_type !== 'application/pdf' || file.data.size_bytes < 1 || file.data.size_bytes > 25 * 1024 * 1024) return { data: null, error: getError('projects/customers-agreement-executed-file-required') } as const
  if (!storage) return { data: null, error: getError('projects/customers-storage-unavailable') } as const
  try {
    const current = await storage.files.verifyAgreement(fileId, caller.data)
    if (current.error) return { data: null, error: getError(current.error.code === 'storage/object-changed' ? 'projects/customers-approval-hash-mismatch' : 'projects/customers-storage-unavailable') } as const
    if (current.data.sha256 !== current.data.recorded_sha256 || current.data.object_identity !== current.data.recorded_object_identity) return { data: null, error: getError('projects/customers-approval-hash-mismatch') } as const
    return { data: { id: fileId, sha256: current.data.sha256, objectIdentity: current.data.object_identity, caller: caller.data }, error: null } as const
  } catch {
    return { data: null, error: getError('projects/customers-storage-unavailable') } as const
  }
}
