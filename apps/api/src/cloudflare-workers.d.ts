// Declare only the Worker runtime modules used by the API. Import the SDK's
// module types so Worker globals do not replace the Node/DOM types in Express.
declare module 'cloudflare:node' {
  export function httpServerHandler(options: {
    port: number
  }): import('@cloudflare/workers-types').ExportedHandler
}

declare module 'cloudflare:workers' {
  export const env: unknown
  export function waitUntil(promise: Promise<unknown>): void
}
