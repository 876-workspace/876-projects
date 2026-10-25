import { createProjectsServiceCredential } from '@876/projects/service'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import { DEFAULT_PROJECTS_API_URL } from './config.js'

let credential: ServiceCredential | undefined

/**
 * The MCP server's credential for the Projects API.
 *
 * Initialization is lazy so module import never captures the deployment
 * secret before runtime configuration is available. The credential exchanges
 * `API_876_SECRET_KEY` at Projects API for Projects audience tokens
 * and fails closed with `service-auth/not-configured` when the secret is
 * absent, which each SDK client maps to its own not-configured error.
 *
 * Callers pass the validated `Config.secretKey` so the credential uses the
 * same trimmed value startup validation accepted. The trimmed `||` chain
 * keeps an empty host-provided variable from shadowing a real fallback the
 * way `??` would.
 */
export function serviceCredential(
  validatedSecretKey?: string,
  baseUrl = process.env.PROJECTS_API_URL?.trim() || DEFAULT_PROJECTS_API_URL
): ServiceCredential {
  credential ??= createProjectsServiceCredential({
    secretKey:
      validatedSecretKey?.trim() ||
      process.env.API_876_SECRET_KEY?.trim() ||
      process.env.PROJECTS_INTERNAL_KEY?.trim(),
    baseUrl,
  })
  return credential
}

/** Test-only reset (with an optional replacement) for env isolation. */
export function resetServiceCredentialForTest(replacement?: ServiceCredential) {
  credential = replacement
}
