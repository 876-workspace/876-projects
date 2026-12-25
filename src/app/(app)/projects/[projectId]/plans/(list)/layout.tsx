import {
  ProjectListLayout,
  type ProjectListLayoutProps,
} from '../../_components/project-list-layout'

export default function ProjectPlansLayout(props: ProjectListLayoutProps) {
  return (
    <ProjectListLayout resource="projects.plans" section="plans" {...props} />
  )
}
