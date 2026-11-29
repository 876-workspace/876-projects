export interface ServiceNotification {
  href?: string
  object: string
  id: string
  userId: string
  kind: string
  title: string
  subjectType: string | null
  subjectId: string | null
  readAt: number | null
  createdAt: number
}

export interface NotificationDto {
  href?: string
  object: string
  id: string
  userId: string
  kind: string
  title: string
  subjectType: string | null
  subjectId: string | null
  readAt: number | null
  createdAt: number
}

export interface NotificationListDto {
  object: string
  data: NotificationDto[]
}
