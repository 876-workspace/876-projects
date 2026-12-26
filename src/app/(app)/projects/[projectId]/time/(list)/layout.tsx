import {
  ProjectListLayout,
  type ProjectListLayoutProps,
} from '../../_components/project-list-layout'

export default function ProjectTimeLayout(props: ProjectListLayoutProps) {
  return (
    <ProjectListLayout
      resource="projects.time-entries"
      section="time"
      {...props}
    />
  )
}
