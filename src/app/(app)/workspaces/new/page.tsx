import { redirect } from 'next/navigation'

import { isLocalIdentity } from '@/lib/configuration'
import { getFeatures } from '@/lib/features'
import { OnboardingForm } from '@/app/onboarding/_components/onboarding-form'

export default async function CreateWorkspacePage() {
  if (isLocalIdentity() || !(await getFeatures()).uiFeatures.orgSwitcher)
    redirect('/')
  return <OnboardingForm createNew />
}
