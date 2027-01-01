import { redactSecretShapes } from '@876/projects/secret-shapes'

/** Remove credential patterns and known secrets before diagnostic text leaves the machine. */
export function redactSecrets(
  text: string,
  secretValues: Iterable<string> = []
): string {
  let out = text.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
  for (const value of secretValues) {
    if (value && value.length >= 6) out = out.split(value).join('[redacted]')
  }
  return redactSecretShapes(out)
}
