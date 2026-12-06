## Typecheck fixes

The catalog page and search route pass `capabilities` to the SDK while keeping the `capability` URL parameter. The delivery drilldown uses `Unknown` if currency formatting returns null.

| Check | Result |
| --- | --- |
| Catalog model page, AI delivery page, and drilldown Vitest files | Passed: 3 files, 12 tests |
| Web TypeScript check | Passed: 0 errors |
