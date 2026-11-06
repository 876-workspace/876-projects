import {
  resolveSecureFieldProvider,
  type SealedValue,
  type SecureFieldProvider,
} from '../providers/core/crypto/secure-field.js'

export {
  SecureFieldError,
  type SealedValue,
  type SecureFieldContext,
  type SecureFieldProvider,
} from '../providers/core/crypto/secure-field.js'

export function automationWebhookContext(params: {
  tenantId: string
  ruleId: string
}): Record<string, string> {
  return {
    tenant_id: params.tenantId,
    automation_rule_id: params.ruleId,
    type: 'webhook-secret',
  }
}

let cachedProvider: SecureFieldProvider | null = null

export function getAutomationSecureFieldProvider(): SecureFieldProvider {
  if (!cachedProvider) {
    cachedProvider = resolveSecureFieldProvider({
      vaultEnabled: false,
      secureFieldKey: process.env.SECURE_FIELD_KEY,
    })
  }
  return cachedProvider
}

export function resetAutomationSecureFieldProvider(): void {
  cachedProvider = null
}

export async function sealWebhookSecret(
  tenantId: string,
  ruleId: string,
  plaintext: string
): Promise<SealedValue> {
  return getAutomationSecureFieldProvider().seal(
    plaintext,
    automationWebhookContext({ tenantId, ruleId })
  )
}

export async function unsealWebhookSecret(
  tenantId: string,
  ruleId: string,
  sealed: SealedValue
): Promise<string> {
  return getAutomationSecureFieldProvider().unseal(
    sealed,
    automationWebhookContext({ tenantId, ruleId })
  )
}

export function webhookEndpointContext(params: {
  tenantId: string
  endpointId: string
}): Record<string, string> {
  return {
    tenant_id: params.tenantId,
    webhook_endpoint_id: params.endpointId,
    type: 'webhook-endpoint-secret',
  }
}

export async function sealWebhookEndpointSecret(
  tenantId: string,
  endpointId: string,
  plaintext: string
): Promise<SealedValue> {
  return getAutomationSecureFieldProvider().seal(
    plaintext,
    webhookEndpointContext({ tenantId, endpointId })
  )
}

export async function unsealWebhookEndpointSecret(
  tenantId: string,
  endpointId: string,
  sealed: SealedValue
): Promise<string> {
  return getAutomationSecureFieldProvider().unseal(
    sealed,
    webhookEndpointContext({ tenantId, endpointId })
  )
}

export function importTokenContext(params: {
  tenantId: string
  jobId: string
}): Record<string, string> {
  return {
    tenant_id: params.tenantId,
    import_job_id: params.jobId,
    type: 'import-provider-token',
  }
}

export async function sealImportToken(
  tenantId: string,
  jobId: string,
  plaintext: string
): Promise<SealedValue> {
  return getAutomationSecureFieldProvider().seal(
    plaintext,
    importTokenContext({ tenantId, jobId })
  )
}

export async function unsealImportToken(
  tenantId: string,
  jobId: string,
  sealed: SealedValue
): Promise<string> {
  return getAutomationSecureFieldProvider().unseal(
    sealed,
    importTokenContext({ tenantId, jobId })
  )
}
