# Requests of the mirror

Status: agreed

## Context

The owner asked on 2027-01-02 what one request a minute costs on Cloudflare. The Projects API used 2.2 to 6.0 million ms of processor time a day in the week before, for 34,000 to 85,000 requests. The middle request takes about 21 ms, the average 50 to 70 ms. Each machine already sends one heartbeat a minute.

## Decision

The mirror adds no regular request. The fingerprints and the activity of all sessions of a machine go along in the heartbeat that it sends already, and the answer of the heartbeat names the sessions whose list is needed. A machine without an open session adds nothing to it.

`session-states` is called by itself only to send a changed list, at most once in 5 seconds for a machine, with all changed sessions in one request. In exchange these calls go away: the activity line of each session by itself, the held updates of to-dos, and the heartbeat of each observed session.

## Consequences

- The Projects API may not use more requests or processor time for each open session and hour than before. Phase 7 measures both for a day before and after, and a rise stops the release.
- The heartbeat may not take more than 10 ms longer with 20 equal sessions.
