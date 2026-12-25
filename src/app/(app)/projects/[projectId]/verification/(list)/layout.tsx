import {
  ProjectListLayout,
  type ProjectListLayoutProps,
} from '../../_components/project-list-layout'

export default function ProjectVerificationLayout(
  props: ProjectListLayoutProps
) {
  return (
    <ProjectListLayout
      resource="projects.verification"
      section="verification"
      {...props}
    />
  )
}
