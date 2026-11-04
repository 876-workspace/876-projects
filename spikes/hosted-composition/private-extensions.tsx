/**
 * Private hosted extension fixture for the M1 composition proof.
 *
 * This file is never imported by application source. A hosted build points
 * `PROJECTS_EXTENSIONS_ENTRY` here (or at its real private implementation)
 * and the next.config.ts webpack alias substitutes the reviewed
 * `@/app-host/extensions` module with this one at build time.
 *
 * The marker string is grepped from the compiled output by
 * scripts/verify-hosted-composition.mjs.
 */

export function HostedEditionNotice() {
  return (
    <span data-testid="hosted-edition-notice">
      HOSTED-EXTENSION-MARKER-876 — hosted edition banner
    </span>
  )
}

export const hostedUiExtensions = [
  {
    location: 'workspace-header-actions' as const,
    Component: HostedEditionNotice,
  },
]

export function HostedExtensions({ location }: { location: string }) {
  const installed = hostedUiExtensions.filter(
    (extension) => extension.location === location
  )
  if (!installed.length) return null
  return (
    <>
      {installed.map(({ Component }, index) => (
        <Component key={index} />
      ))}
    </>
  )
}
