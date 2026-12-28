import type { SupportConversation } from '../../resources/native/support-client'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'bun:test'
import { conversationLabel, filterConversations } from '../../resources/native/inbox-filters'
import { normalizeConversation } from '../../resources/native/support-client'

function conversation(overrides: Partial<SupportConversation>): SupportConversation {
  return {
    id: '1',
    subject: 'Refund request',
    customerName: 'Ada',
    customerEmail: 'ada@example.com',
    status: 'open',
    channel: 'web',
    priority: 'normal',
    updatedAt: '',
    preview: '',
    unreadCount: 0,
    assigneeId: '',
    ...overrides,
  }
}

const inbox = [
  conversation({ id: 'a', status: 'open', unreadCount: 2 }),
  conversation({ id: 'b', status: 'open', assigneeId: '7' }),
  conversation({ id: 'c', status: 'snoozed', unreadCount: 1, assigneeId: '7' }),
  conversation({ id: 'd', status: 'resolved', subject: 'Invoice copy' }),
]

const ids = (list: SupportConversation[]) => list.map(c => c.id)
const all = { status: 'all', assignment: 'anyone', unreadOnly: false, query: '' } as const

describe('native inbox filters (#127)', () => {
  it('reads unread counts and assignees from the conversations API', () => {
    const row = normalizeConversation({ id: 9, subject: 'Hi', status: 'OPEN', unread_count: '3', assignee_id: 12 })
    expect(row).toMatchObject({ id: '9', status: 'open', unreadCount: 3, assigneeId: '12' })
    for (const empty of [null, undefined, '', '0', 'null'])
      expect(normalizeConversation({ id: 1, assignee_id: empty }).assigneeId).toBe('')
    expect(normalizeConversation({ id: 1, unread_count: -4 }).unreadCount).toBe(0)
  })

  it('treats snoozed as pending and resolved as closed, the same on Mac and phone', () => {
    expect(ids(filterConversations(inbox, { ...all, status: 'open' }))).toEqual(['a', 'b'])
    expect(ids(filterConversations(inbox, { ...all, status: 'pending' }))).toEqual(['c'])
    expect(ids(filterConversations(inbox, { ...all, status: 'closed' }))).toEqual(['d'])
  })

  it('narrows by assignment and by unread', () => {
    expect(ids(filterConversations(inbox, { ...all, assignment: 'unassigned' }))).toEqual(['a', 'd'])
    expect(ids(filterConversations(inbox, { ...all, assignment: 'assigned' }))).toEqual(['b', 'c'])
    expect(ids(filterConversations(inbox, { ...all, unreadOnly: true }))).toEqual(['a', 'c'])
    expect(ids(filterConversations(inbox, { ...all, unreadOnly: true, assignment: 'assigned' }))).toEqual(['c'])
  })

  it('searches subject, customer and preview without regard to case', () => {
    expect(ids(filterConversations(inbox, { ...all, query: '  INVOICE ' }))).toEqual(['d'])
  })

  it('announces unread state to screen readers, not only with a dot', () => {
    expect(conversationLabel(inbox[0]!)).toBe('2 unread, Refund request, from Ada, open')
    expect(conversationLabel(inbox[3]!)).toBe('Invoice copy, from Ada, resolved')
  })
})

describe('native text fields (#127)', () => {
  // stx maps @change to onValueChange, which a native text field never sends:
  // typing only reaches the screen through @input (onChangeText).
  it('binds every phone text field with @input', () => {
    for (const screen of ['Inbox', 'Settings']) {
      const source = readFileSync(`resources/native/mobile/${screen}.stx`, 'utf8')
      const fields = source.match(/<text-input\b[^>]*>/g) ?? []
      expect(fields.length).toBeGreaterThan(0)
      for (const field of fields) {
        expect(field).toContain('@input=')
        expect(field).not.toContain('@change=')
      }
    }
  })

  it('keeps the connect fields verbatim', () => {
    const source = readFileSync('resources/native/mobile/Settings.stx', 'utf8')
    const field = (label: string) => source.match(new RegExp(`<text-input\\b[^>]*accessibilityLabel="${label}"[^>]*>`))?.[0] ?? ''
    expect(field('HQ.support URL')).toContain('type="url"')
    for (const label of ['Project slug', 'API key']) {
      expect(field(label)).toContain('autoCapitalize="none"')
      expect(field(label)).toContain('autoCorrect="off"')
    }
  })
})
