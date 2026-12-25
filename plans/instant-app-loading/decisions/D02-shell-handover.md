# How the stored shell hands over to the page

## Context

Next.js expects to start against the exact HTML its server sent. Safari has rejected redirects passed on by our service worker, which broke sign-in.

## Decision

The service worker answers an eligible page request with the stored shell. The shell checks the connection with a tiny static file, tells the worker it is ready, and reloads the same address. The worker leaves that second request alone, so the browser loads the real page itself. The shell stays on screen until the real page paints.

If the worker does not reply, or the same address comes back to the shell within 10 seconds, the shell loads the address with `shell=off`, which the worker always ignores. The app removes that parameter.

## Rationale

The real page arrives exactly as it does today: redirects, cookies, sign-in callbacks, streaming and history are the browser's. The worker never handles a network response, which is what Safari rejected.

## Alternatives considered

- Fetch the page in the shell and write it into the document: saves one small step, but scripts, history and redirects would behave differently from a normal load.
- Send the shell first and the server's page after it in one response: gives two documents in one and breaks how React starts.
- Start Next.js from the stored page: it has no code or data for the route, so it would fail to match.

## Consequences

The data does not arrive sooner; the interface does. The connection check adds one short request to a static file, which does not start the Worker. The handover is checked on a real iPhone before release.
