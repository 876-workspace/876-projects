# Page data of an organization with a blocked subscription

Issue: PROJ-1355 · Goal: Instant loading and navigation in 876 Projects

## Summary

Only the signed-in frame checks the organization's Projects subscription. A page renders beside the frame, so its data can be sent before the frame redirects. The page checks must refuse the same organizations.

## Approach

| Phase | Name | Brief |
| --- | --- | --- |
| Phase 1 | Subscription check in the page guards | `briefs/01-subscription-check-in-the-page-guards.md` |
