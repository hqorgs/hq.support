import type { SupportConversation } from './support-client'

export type StatusFilter = 'open' | 'pending' | 'closed' | 'all'
export type AssignmentFilter = 'anyone' | 'unassigned' | 'assigned'

export interface InboxFilters {
  status: StatusFilter
  assignment: AssignmentFilter
  unreadOnly: boolean
  query: string
}

export const ASSIGNMENT_FILTERS: ReadonlyArray<{ value: AssignmentFilter, label: string }> = [
  { value: 'anyone', label: 'Anyone' },
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'assigned', label: 'Assigned' },
]

function matchesStatus(status: string, filter: StatusFilter): boolean {
  if (filter === 'open')
    return status === 'open'
  if (filter === 'pending')
    return status === 'pending' || status === 'snoozed'
  if (filter === 'closed')
    return status === 'closed' || status === 'resolved'
  return true
}

/**
 * The conversations the inbox shows for a set of filters. The Mac app and the
 * phone both call this, so a filter means the same thing on each.
 */
export function filterConversations(list: readonly SupportConversation[], filters: InboxFilters): SupportConversation[] {
  const query = filters.query.trim().toLowerCase()
  return list.filter((c) => {
    if (!matchesStatus(c.status, filters.status))
      return false
    if (filters.assignment === 'unassigned' && c.assigneeId)
      return false
    if (filters.assignment === 'assigned' && !c.assigneeId)
      return false
    if (filters.unreadOnly && c.unreadCount <= 0)
      return false
    if (query && !`${c.subject} ${c.customerName} ${c.customerEmail} ${c.preview}`.toLowerCase().includes(query))
      return false
    return true
  })
}

/** Short screen-reader text for a row, so unread state is announced, not only drawn. */
export function conversationLabel(c: SupportConversation): string {
  const unread = c.unreadCount > 0 ? `${c.unreadCount} unread, ` : ''
  return `${unread}${c.subject}, from ${c.customerName}, ${c.status}`
}
