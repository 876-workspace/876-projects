// Stand-in for the Workers-only module so Vite can resolve it in tests.
export const env: Record<string, unknown> = {}
export function waitUntil(): void {}
