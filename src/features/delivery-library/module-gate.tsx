import type { ReactNode } from 'react'

export function isDeliveryLibraryModuleEnabled(
  enabledModules: readonly string[] | undefined
): boolean {
  return (
    enabledModules === undefined || enabledModules.includes('delivery-library')
  )
}

export function isModuleDisabledCode(code: string | undefined): boolean {
  return code === 'projects/module-disabled'
}

export function isForbiddenCode(code: string | undefined): boolean {
  return code === 'projects/forbidden' || code === 'projects/unauthorized'
}

export function DeliveryLibraryModuleDisabled({
  message,
}: {
  message?: string
}): ReactNode {
  return (
    <div
      role="status"
      data-testid="delivery-library-module-disabled"
      className="rounded border p-6 text-sm text-muted-foreground"
    >
      <p className="font-medium text-foreground">
        Delivery Library module is disabled
      </p>
      <p className="mt-1">
        {message ??
          'Enable the Delivery Library module in organization settings to manage the service catalog and generate engagement requirements.'}
      </p>
    </div>
  )
}

export function DeliveryLibraryForbidden({
  message,
}: {
  message?: string
}): ReactNode {
  return (
    <div
      role="alert"
      data-testid="delivery-library-forbidden"
      className="rounded border p-6 text-sm text-muted-foreground"
    >
      <p className="font-medium text-foreground">
        You do not have access to the service catalog
      </p>
      <p className="mt-1">
        {message ??
          'Managing the catalog and generating engagement requirements needs the platform manage permission. Ask an organization admin for access.'}
      </p>
    </div>
  )
}
