/** The Workers runtime module, imported only when running on Workers. */
declare module 'cloudflare:workers' {
  export const env: unknown
  export function waitUntil(promise: Promise<unknown>): void
}
