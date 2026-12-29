import type { SupportConversation } from '../../resources/native/support-client'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'bun:test'
import { conversationLabel, filterConversations } from '../../resources/native/inbox-filters'
import { normalizeConversation, READ_ONLY_THREAD_NOTE, webInboxUrl } from '../../resources/native/support-client'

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
    const fields = ['Inbox', 'Quotas', 'Settings'].flatMap(screen => readFileSync(`resources/native/mobile/${screen}.stx`, 'utf8').match(/<text-input\b[^>]*>/g) ?? [])
    expect(fields.length).toBeGreaterThan(0)
    for (const field of fields) {
      expect(field).toContain('@input=')
      expect(field).not.toContain('@change=')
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

describe('native read-only conversations (#127)', () => {
  // The native apps hold a project read key. The server keeps message text
  // from read keys and refuses their replies, so the apps must not offer a
  // composer that can never send: they point to the web inbox instead.
  const screens = ['resources/native/desktop/Main.stx', 'resources/native/mobile/Inbox.stx']

  it('opens the web inbox on the profile host', () => {
    expect(webInboxUrl({ url: 'http://localhost:3340/', project: 'p1' })).toBe('http://localhost:3340/app')
    expect(webInboxUrl({ url: 'hq.support', project: 'p1' })).toBe('https://hq.support/app')
    expect(webInboxUrl(null)).toBe('https://hq.support/app')
  })

  it('offers no reply composer on Mac or phone', () => {
    for (const path of screens) {
      const source = readFileSync(path, 'utf8')
      expect(source).not.toContain('sendSupportMessage')
      expect(source).not.toMatch(/accessibilityLabel="Reply to customer"/)
      expect(source).toContain('webInboxUrl(')
    }
    expect(readFileSync('resources/native/desktop/Main.stx', 'utf8')).not.toContain('\'send-reply\'')
  })

  it('explains why a conversation shows no message text', () => {
    for (const path of screens)
      expect(readFileSync(path, 'utf8')).toContain('READ_ONLY_THREAD_NOTE')
    expect(READ_ONLY_THREAD_NOTE).toContain('web inbox')
  })
})
