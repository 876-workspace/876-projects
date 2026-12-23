# Streaming the frame before access is known

## Context

The page is blank because nothing is sent until access is confirmed. Access must still be confirmed before any protected content appears.

## Decision

- The signed-in layout first checks for a session cookie, without a network call. No cookie means a normal 307 to sign in.
- With a cookie, it sends the frame skeleton at once and confirms access inside a Suspense boundary. Only then does it render the frame and the page.
- Every page keeps its own access check. Moving or removing one is not allowed.
- After streaming has started, a redirect for an ended session, missing organization or blocked access is carried out by the browser, and the response status is 200.

## Rationale

The skeleton contains nothing private. React renders a page beside its layout, so the layout was never what protected the page.

## Alternatives considered

- Keep the layout blocking and make it faster: still blank on a cold Worker.
- Send the frame with the last known name and organization: would need private data before access is known.

## Consequences

Monitoring that relies on a 307 for ended sessions sees 200 instead. Signed-out visitors are unchanged.
