export const localSuccess = <T>(data: T) => ({ data, error: null })
export const localFailure = <C extends string>(code: C, message = 'The requested local resource is unavailable.') =>
  ({ data: null, error: { code, message } })

// No service credential is sent on the wire by local adapters.
export const localCredential = {
  async headersFor() { return localSuccess({}) },
}
