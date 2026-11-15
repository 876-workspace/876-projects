# L18: investigate Linear's release CLI against 876 (read-only)

**Trigger:** any time. D19. **Output:** the report only.

## Questions

1. What does `linear/linear-release` (github.com/linear/linear-release) send: endpoint, authentication (pipeline access
   key), payload (name/version, commit sha, issue references, stage)? Read its source and README.
2. Could `apps/api/src/modules/linear-compat` accept those calls and map them to `ReleaseUnit` (pipeline), `Release`,
   `Deployment` and change entries without a second release model?
3. What would not map (stages, continuous auto-complete), and would supporting it change any decision (D07, D08)?

Answer with a recommendation: build (with a brief outline), or do not build (why).
