/** Trust forwarded addresses only when the deployment declares its proxy hops. */
export function trustedProxyHops(env: NodeJS.ProcessEnv = process.env): number {
  const value = env.PROJECTS_TRUST_PROXY?.trim() || '0'
  if (!/^(?:[0-9]|10)$/.test(value))
    throw new Error(
      'PROJECTS_TRUST_PROXY must be a trusted proxy hop count from 0 to 10.'
    )
  return Number(value)
}
