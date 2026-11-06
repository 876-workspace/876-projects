/**
 * Calls a service's own cron route from a Netlify scheduled function, with the
 * bearer credential Vercel Cron sent. A failed run throws so it shows in logs.
 */
export function cronFunction(path) {
  return async (_request, context) => {
    const response = await fetch(new URL(path, context.site.url), {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    })
    if (!response.ok)
      throw new Error(`Cron ${path} failed with ${response.status}`)
  }
}
