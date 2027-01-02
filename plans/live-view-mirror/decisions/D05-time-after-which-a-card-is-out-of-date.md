# Time after which a card is out of date

Status: agreed

## Context

A heartbeat keeps a card looking alive while its details are old.

## Decision

The machine confirms each session once a minute. A running session whose list or activity was not confirmed for three minutes is out of date: three missed requests, so that one slow request does not raise it. The card then says since when and does not show the old activity as current. After ten minutes the owner of the session gets one notice, with the reason if the machine knows it.

`synced` is used only for a list confirmed within three minutes.

## Consequences

PROJ-1806 asked for two minutes. Three avoids false marks with one request a minute.
