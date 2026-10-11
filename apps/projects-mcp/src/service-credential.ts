import {
  createServiceCredential,
  type ServiceCredential,
} from '@876/core/service-auth/client'

let credential: ServiceCredential | undefined

/**
 * The MCP server's one service credential for every outbound 876 call.
 *
 * Initialization is lazy so module import never captures the deployment
 * secret before runtime configuration is available. The credential exchanges
 * `API_876_SECRET_KEY` for audience-bound service tokens (Projects, Time)
 * and fails closed with `service-auth/not-configured` when the secret is
 * absent, which each SDK client maps to its own not-configured error.
 *
 * Callers pass the validated `Config.secretKey` so the credential uses the
 * same trimmed value startup validation accepted. The trimmed `||` chain
 * keeps an empty host-provided variable from shadowing a real fallback the
 * way `??` would.
 */
export function serviceCredential(
  validatedSecretKey?: string
): ServiceCredential {
  credential ??= createServiceCredential({
    secretKey:
      validatedSecretKey?.trim() ||
      process.env.API_876_SECRET_KEY?.trim() ||
      process.env.PROJECTS_INTERNAL_KEY?.trim(),
    apiUrl: process.env.API_URL,
  })
  return credential
}

/** Test-only reset (with an optional replacement) for env isolation. */
export function resetServiceCredentialForTest(replacement?: ServiceCredential) {
  credential = replacement
}
