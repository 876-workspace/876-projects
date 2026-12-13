'use client'

import { useMemo, useState } from 'react'
import type {
  AgentSession,
  ExecutionBoard,
  FleetStatus,
} from '@876/projects/contracts'

import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { EMPTY_FLEET, FLEET_REFRESH_MS, fetchBoard } from './fleet-data'
import { fetchFleet } from './fleet-page'
import { QueueAdmissionRail } from './queue-admission-rail'
import { QueueLoadTable } from './queue-load-table'
import {
  buildQueueRotaModel,
  resolveQueueAnchor,
  shiftQueueAnchor,
  type QueueRotaScale,
} from './queue-rota-model'
import { QueueRotaTimeline } from './queue-rota-timeline'
import { useViewerTimeZone } from './use-viewer-time-zone'

const refreshInterval = () => FLEET_REFRESH_MS
const EMPTY_SESSIONS: readonly AgentSession[] = []

/** Fleet Queue rota: machine timeline, capacity bar, load table, and admission rail (f07.png). */
export function QueuePage({
  initialBoard,
  initialFleet = EMPTY_FLEET,
  initialSessions = EMPTY_SESSIONS,
  initialError = false,
  generatedAt,
}: {
  initialBoard: ExecutionBoard
  initialFleet?: FleetStatus
  initialSessions?: readonly AgentSession[]
  initialError?: boolean
  generatedAt: number
}) {
  const liveBoard = useLiveSnapshot(
    initialBoard,
    generatedAt,
    initialError ? 'error' : 'ok',
    true,
    fetchBoard,
    refreshInterval
  )
  const pollFleet =
    initialFleet.machines.length > 0 || initialFleet.accounts.length > 0
  const liveFleet = useLiveSnapshot(
    initialFleet,
    generatedAt,
    initialError ? 'error' : 'ok',
    pollFleet,
    fetchFleet,
    refreshInterval
  )

  const timeZone = useViewerTimeZone()
  const [scale, setScale] = useState<QueueRotaScale>('day')
  // Any time inside the shown window; the model snaps it to local midnight.
  const [anchor, setAnchor] = useState<number>(generatedAt)

  const handleScaleChange = (nextScale: QueueRotaScale) => {
    setScale(nextScale)
    setAnchor(resolveQueueAnchor(liveBoard.now, nextScale, timeZone))
  }

  const handleShift = (direction: 'previous' | 'next' | 'today') => {
    setAnchor((current) =>
      shiftQueueAnchor(
        resolveQueueAnchor(current, scale, timeZone),
        scale,
        direction,
        liveBoard.now,
        timeZone
      )
    )
  }

  const model = useMemo(
    () =>
      buildQueueRotaModel({
        board: liveBoard.data,
        fleet: liveFleet.data,
        sessions: initialSessions,
        scale,
        anchor,
        now: liveBoard.now,
        timeZone,
      }),
    [
      liveBoard.data,
      liveBoard.now,
      liveFleet.data,
      initialSessions,
      scale,
      anchor,
      timeZone,
    ]
  )

  return (
    <div className="@container space-y-4">
      {liveBoard.failed || liveBoard.authRequired ? (
        <Callout
          tone="negative"
          role="alert"
          label="The queue could not be refreshed"
        >
          Showing the last available requests.
        </Callout>
      ) : null}

      {!model.hasAnyActivity ? (
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Nothing is queued.</EmptyTitle>
                <EmptyDescription>
                  Requests appear here from the moment an orchestrator asks for
                  a worker until it ends.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-4">
            <QueueRotaTimeline
              model={model}
              onScaleChange={handleScaleChange}
              onShift={handleShift}
            />
            <QueueLoadTable
              machineLoad={model.machineLoad}
              accountLoad={model.accountLoad}
            />
          </div>

          <QueueAdmissionRail
            admissionSteps={model.admissionSteps}
            orderedRequests={model.orderedRequests}
            nextQueuedCount={model.nextQueued.length}
          />
        </div>
      )}
    </div>
  )
}
