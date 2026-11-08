import type { HostedPageProps } from '../../../src/app-host/extension-types'
import { FIXTURE_MARKER } from './marker'

export default function FixturePage({ path, projectId }: HostedPageProps) {
  return (
    <div data-fixture-page data-project={projectId ?? ''}>
      {FIXTURE_MARKER} /{path.join('/')}
    </div>
  )
}
