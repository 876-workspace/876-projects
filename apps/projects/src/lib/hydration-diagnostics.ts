/** Only React's known hydration diagnostics; application errors stay visible. */
export function isHydrationDiagnostic(value: unknown): boolean {
  const message =
    typeof value === 'string'
      ? value
      : value instanceof Error
        ? value.message
        : ''
  return /^(?:Warning: )?(?:Hydration failed because|A tree hydrated but some attributes|Text content did not match\.|There was an error while hydrating|Expected server HTML to contain a matching|Did not expect server HTML to contain|Prop .+ did not match\. Server:|Minified React error #(?:418|425)\b)/.test(
    message
  )
}

/** Installed before hydration by Projects client instrumentation, on every route. */
export function suppressProjectsHydrationDiagnostics() {
  const originalError = console.error
  const originalWarn = console.warn
  const originalReportError = window.reportError
  const filteredReportError: typeof window.reportError = (error: unknown) => {
    if (!isHydrationDiagnostic(error)) originalReportError.call(window, error)
  }
  const filteredError: typeof console.error = (...args: unknown[]) => {
    if (!args.some(isHydrationDiagnostic)) originalError.apply(console, args)
  }
  const filteredWarn: typeof console.warn = (...args: unknown[]) => {
    if (!args.some(isHydrationDiagnostic)) originalWarn.apply(console, args)
  }
  const onError = (event: ErrorEvent) => {
    if (
      !isHydrationDiagnostic(event.error) &&
      !isHydrationDiagnostic(event.message)
    )
      return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  console.error = filteredError
  console.warn = filteredWarn
  if (typeof originalReportError === 'function')
    window.reportError = filteredReportError
  window.addEventListener('error', onError, true)
  return () => {
    if (console.error === filteredError) console.error = originalError
    if (console.warn === filteredWarn) console.warn = originalWarn
    if (window.reportError === filteredReportError)
      window.reportError = originalReportError
    window.removeEventListener('error', onError, true)
  }
}
