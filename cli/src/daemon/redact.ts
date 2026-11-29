/** Remove secret-looking material from text before it is shown or stored. */
export function redactSecrets(
  text: string,
  secretValues: Iterable<string> = []
): string {
  let out = text
  for (const value of secretValues) {
    if (value && value.length >= 6) out = out.split(value).join('[redacted]')
  }
  return out
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[redacted]')
    .replace(
      /((?:token|secret|password|credential|api[_-]?key)[A-Za-z0-9_]*["']?\s*[:=]\s*["']?)[^\s"',;]{6,}/gi,
      '$1[redacted]'
    )
}
