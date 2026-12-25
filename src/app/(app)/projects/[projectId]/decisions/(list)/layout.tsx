import {
  ProjectListLayout,
  type ProjectListLayoutProps,
} from '../../_components/project-list-layout'

export default function ProjectDecisionsLayout(props: ProjectListLayoutProps) {
  return (
    <ProjectListLayout
      resource="projects.decisions"
      section="decisions"
      {...props}
    />
  )
}
