# Performance rules

Read only the row matching the change. Skip this index when none matches.
Paths below are relative to this index. A companion reference is not a preload list.

Existing references may enter through [performance.md](../performance.md); select
only the category matching the measured bottleneck.

| Read when                                                                            | Rule                                                                |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| investigating sequential awaits or request waterfalls                                | [performance-waterfalls.md](../performance-waterfalls.md)           |
| investigating bundle size, imports, or lazy loading                                  | [performance-bundle-size.md](../performance-bundle-size.md)         |
| investigating server rendering, caching, or serialization costs                      | [performance-server-side.md](../performance-server-side.md)         |
| investigating client request deduplication or subscription costs                     | [performance-client-fetching.md](../performance-client-fetching.md) |
| fixing unnecessary React rerenders or unstable dependencies                          | [performance-rerender.md](../performance-rerender.md)               |
| investigating DOM, SVG, CSS, or hydration rendering costs                            | [performance-rendering.md](../performance-rendering.md)             |
| measuring JavaScript loops, lookups, or computation costs                            | [performance-js.md](../performance-js.md)                           |
| applying measured advanced callback or initialization optimizations                  | [performance-advanced.md](../performance-advanced.md)               |
| changing loading.tsx, layout awaits, auth guard latency, or database client lifetime | [navigation-performance.md](../navigation-performance.md)           |
