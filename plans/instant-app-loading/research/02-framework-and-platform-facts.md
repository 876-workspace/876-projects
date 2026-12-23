# Framework and platform facts behind the design

## Question

What do the installed Next.js, OpenNext and Cloudflare Workers do that decides the design?

## Findings

| Fact | Source |
| --- | --- |
| A dynamic page is not loaded ahead of a tap unless it has a `loading` file | Next.js 16.3.1 `01-app/02-guides/prefetching.md`, installed copy |
| Without Cache Components, navigation waits for a layout that awaits data | `loading.md`, quoted in the `navigation-performance` rule |
| `onRouterTransitionStart(url, type)` in `instrumentation-client.ts` runs at the start of every push, replace and back or forward move | installed `instrumentation-client.md` |
| `Link` calls it inside `React.startTransition`, so ordinary React state set there would wait with the navigation. `useSyncExternalStore` updates do not wait | installed `client/app-dir/link.js`, `client/components/app-router-instance.js` |
| `experimental.useOffline` handles lost connections for in-app moves only; a full load offline needs a service worker | installed `offline-support.md` |
| OpenNext 1.21.1 leaves `routePreloadingBehavior` at `none` because loading routes early costs CPU at start | installed `config.d.ts` |
| Bundle size and start CPU are the two limits that decide cold starts | [Cloudflare: shard and conquer](https://blog.cloudflare.com/eliminating-cold-starts-2-shard-and-conquer/), read as a search summary, not in full |
| A worker that answers a page with an empty preload response leaves an installed iOS app white | [WebKit reports](https://bugs.webkit.org/show_bug.cgi?id=256280), read as search summaries |

## What our own history adds

- Projects' `public/sw.js` says Safari failed to render a page answered from a worker, and that a stored document can pair old markup with newer code.
- 876 commit `efd2c5654` records the reason for the Safari failure: Safari rejects the redirect a worker passes on and runs the request again.
- 876 commit `858de780d` stopped Console storing scripts after old ones ran against new pages.

The design follows from these: the worker only ever answers with a page that contains no application code and is not a redirect.

## Limitations

- No device test was run. Whether iOS keeps the shell painted while the real page loads is expected, not verified.
