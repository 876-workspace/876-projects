/**
 * Temporary switch for Issue claim refusals (PROJ-1123). Claims are always
 * recorded, heartbeated, listed and released; only `SCOPE_CONFLICT` stops
 * while `ISSUE_CLAIMS_ENFORCEMENT` is `off`. `ISSUE_CLAIMED` always applies.
 * Unset or any other value enforces.
 */
export function claimEnforcement(
  value: string | undefined = process.env.ISSUE_CLAIMS_ENFORCEMENT
): 'on' | 'off' {
  return value?.trim().toLowerCase() === 'off' ? 'off' : 'on'
}

export function claimRefusalsEnabled(): boolean {
  return claimEnforcement() === 'on'
}
