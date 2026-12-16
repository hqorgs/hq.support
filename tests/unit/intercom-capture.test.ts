import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { attachmentIdentity } from '../../app/Support/intercom-bundle'
import { captureIntercomBundle, inventoryIntercomConversations, writeIntercomCapture } from '../../app/Support/intercom-capture'

const firstInventoryPage = Array.from({ length: 100 }, (_, index) => ({ id: String(index + 1), source: { body: 'private message' } }))
const inventoryCursor = 'cursor-for-page-two=='

test('lists Intercom IDs across regional cursors and writes a private capture plan', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'intercom-inventory-'))
  try {
    const requests: (string | null)[] = []
    const { archive, summary } = await inventoryIntercomConversations('au', {
      token: 'inventory-fixture',
      async transport(url, init) {
        expect(url.origin + url.pathname).toBe('https://api.au.intercom.io/conversations')
        expect(init.method).toBe('GET')
        expect(init.redirect).toBe('error')
        expect(new Headers(init.headers).get('authorization')).toBe('Bearer inventory-fixture')
        expect(new Headers(init.headers).get('intercom-version')).toBe('2.18')
        expect(url.searchParams.get('per_page')).toBe('100')
        requests.push(url.searchParams.get('starting_after'))
        const page = requests.length
        const pages = { page, per_page: '100', total_pages: 2, ...(page === 1 ? { next: { page: 2, starting_after: inventoryCursor } } : {}) }
        const conversations = page === 1 ? firstInventoryPage : [{ id: '9007199254740993' }]
        return Response.json({ type: 'conversation.list', conversations, pages, total_count: 101 })
      },
    })
    expect(requests).toEqual([null, inventoryCursor])
    expect(summary).toEqual({ region: 'au', conversations: 101, pages: 2 })
    expect(JSON.parse(archive)).toEqual({ region: 'au', conversations: [...firstInventoryPage.map(item => item.id), '9007199254740993'] })
    const path = join(directory, 'plan.json')
    await writeIntercomCapture(path, archive)
    expect((await stat(path)).mode & 0o777).toBe(0o600)
    await expect(writeIntercomCapture(path, '{}')).rejects.toThrow()
    expect(await readFile(path, 'utf8')).toBe(archive)
  }
  finally { await rm(directory, { recursive: true, force: true }) }
})

test('refuses an incomplete or changing Intercom inventory', async () => {
  const first = { type: 'conversation.list', conversations: firstInventoryPage, total_count: 101, pages: { page: 1, per_page: 100, total_pages: 2, next: { page: 2, starting_after: inventoryCursor } } }
  for (const changes of [
    { conversations: [] },
    { conversations: [{ id: '1' }] },
    { conversations: [{ id: '101' }], total_count: 102 },
    { conversations: [{ id: '101' }], pages: { page: 2, next: { page: 3, starting_after: inventoryCursor } } },
  ]) {
    let requests = 0
    await expect(inventoryIntercomConversations('us', { token: 'fixture', async transport() {
      const response = ++requests === 1 ? first : { ...first, pages: { page: 2 }, ...changes }
      return Response.json(response)
    } })).rejects.toThrow()
    expect(requests).toBe(2)
  }
  await expect(inventoryIntercomConversations('us', { token: 'fixture', async transport() {
    return Response.json({ type: 'conversation.list', conversations: [], total_count: 0, pages: null })
  } })).resolves.toMatchObject({ summary: { conversations: 0, pages: 1 } })
})

test('captures selected Intercom pages and private local attachments without following cursor or attachment hosts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'intercom-capture-'))
  try {
    await writeFile(join(directory, 'first.txt'), 'initial bytes')
    const attachmentUrl = 'https://files.example.test/initial?private=signed'
    const capture = {
      region: 'eu', contacts: ['c1'], conversations: ['12345'],
      files: [{ conversationId: '12345', index: 0, path: 'first.txt' }],
    }
    const calls: URL[] = []
    const { archive, summary } = await captureIntercomBundle(capture, {
      token: 'controlled-key', directory,
      async transport(url, init) {
        calls.push(url)
        expect(url.origin).toBe('https://api.eu.intercom.io')
        expect(init.method).toBe('GET')
        expect(init.redirect).toBe('error')
        expect(new Headers(init.headers).get('authorization')).toBe('Bearer controlled-key')
        expect(new Headers(init.headers).get('intercom-version')).toBe('2.18')
        if (url.pathname === '/contacts/c1') return Response.json({ type: 'contact', id: 'c1', name: 'Fixture Contact' })
        expect(url.pathname).toBe('/conversations/12345')
        expect([...url.searchParams.keys()]).toEqual(['page', 'per_page', 'display_as'])
        expect(url.searchParams.get('display_as')).toBe('plaintext')
        const page = Number(url.searchParams.get('page'))
        const source = { body: 'initial text', attachments: [{ url: attachmentUrl, filesize: 13 }] }
        const replies = page === 1 ? Array.from({ length: 100 }, (_, index) => ({ id: String(index), attachments: [] }))
          : [{ id: '100', body: 'later text', attachments: [{ url: 'https://files.example.test/any-note' }] }]
        const next = page === 1 ? 'https://untrusted.example.test/conversations/12345?page=2' : null
        return Response.json({ id: '12345', source, conversation_parts: { conversation_parts: replies, total_count: replies.length, pages: { page, per_page: 100, total_pages: 2, next } } })
      },
    })
    expect(calls.map(url => [url.pathname, url.searchParams.get('page')])).toEqual([
      ['/contacts/c1', null], ['/conversations/12345', '1'], ['/conversations/12345', '2'],
    ])
    const value = JSON.parse(archive)
    expect(value.conversations[0].pages[1].response.conversation_parts.conversation_parts[0].body).toBe('later text')
    expect(value.attachmentFiles).toEqual([{ url: attachmentUrl, data: Buffer.from('initial bytes').toString('base64'), sha256: createHash('sha256').update('initial bytes').digest('hex') }])
    expect(summary).toEqual({ contacts: 1, conversations: 1, files: 1, missingAttachments: [{ conversationId: '12345', partId: '100', index: 0 }] })
    expect(archive).not.toContain('controlled-key')
    const output = join(directory, 'archive.json')
    await writeIntercomCapture(output, archive)
    expect((await stat(output)).mode & 0o777).toBe(0o600)
    await expect(writeIntercomCapture(output, '{}')).rejects.toThrow()
    expect(await readFile(output, 'utf8')).toBe(archive)
  }
  finally { await rm(directory, { recursive: true, force: true }) }
})

test('refuses a filtered, noncontiguous or truncated sequence and reports missing sources by ID', async () => {
  const plan = { conversations: ['12345'] }
  const parts = Array.from({ length: 100 }, (_, index) => ({ id: String(index) }))
  for (const next of ['https://api.intercom.io/conversations/12345?page=2&include_part_types=comment', 'https://api.intercom.io/conversations/12345?page=3', null]) {
    let calls = 0
    await expect(captureIntercomBundle(plan, { token: 'controlled-key', directory: tmpdir(), async transport() {
      calls++
      return Response.json({ id: '12345', source: {}, conversation_parts: { conversation_parts: parts, total_count: 100, pages: { page: 1, per_page: 100, total_pages: 2, next } } })
    } })).rejects.toThrow()
    expect(calls).toBe(1)
  }
  await expect(captureIntercomBundle(plan, {
    token: 'controlled-key', directory: tmpdir(), transport: async () => new Response('private body', { status: 404 }),
  })).rejects.toThrow('Intercom conversations/12345 returned HTTP 404.')
})

test('opt-in capture downloads bounded regional files without credentials and reports failed positions privately', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'intercom-download-'))
  try {
    await writeFile(join(directory, 'local.txt'), 'retained')
    const local = 'https://downloads.intercomcdn.eu/original.txt'
    const downloaded = 'https://downloads.intercomcdn.eu/i/o/retained.txt?private=signed'
    const redirect = 'https://tenant.intercom-attachments.eu/redirect.txt'
    const mismatched = 'https://tenant.intercom-attachments.eu/changed-size.txt'
    const expired = 'https://tenant.intercom-attachments.eu/expired.txt'
    const foreign = 'https://downloads.intercomcdn.com/wrong-region.txt'
    const oversized = 'https://tenant.intercom-attachments.eu/large.txt'
    const extra = 'https://unapproved.example.test/asset.txt'
    const calls: string[] = []
    const { archive, summary } = await captureIntercomBundle({
      region: 'eu', conversations: ['12345'],
      files: [{ conversationId: '12345', index: 0, path: 'local.txt' }],
    }, {
      token: 'controlled-read-token', directory, downloadAttachments: true,
      async transport(url, init) {
        expect(url.origin).toBe('https://api.eu.intercom.io')
        expect(new Headers(init.headers).get('authorization')).toBe('Bearer controlled-read-token')
        const source = { attachments: [
          { url: local, filesize: 8 },
          { url: downloaded, filesize: 4 },
          { url: redirect },
          { url: mismatched, filesize: 3 },
          { url: expired },
          { url: foreign },
          { url: oversized, filesize: 10_000_000 },
          { url: extra },
        ] }
        const parts = [{ id: 'note-1', part_type: 'note', attachments: [
          { url: downloaded, filesize: 4 }, { url: expired }, { url: 'ftp://file.example/private' }, {},
        ] }]
        return Response.json({ id: '12345', source, conversation_parts: { conversation_parts: parts, total_count: 1, pages: { page: 1, per_page: 100, total_pages: 1, next: null } } })
      },
      async fetchAttachment(url, init, options) {
        calls.push(url)
        expect(init?.method).toBe('GET')
        expect(init?.credentials).toBe('omit')
        expect(new Headers(init?.headers).has('authorization')).toBe(false)
        expect(new Headers(init?.headers).has('cookie')).toBe(false)
        expect(options?.maxRedirects).toBe(0)
        expect(options?.timeoutMs).toBe(15_000)
        expect(options?.maxBytes).toBeGreaterThan(0)
        expect(options?.maxBytes).toBeLessThan(10_000_000)
        if (url === downloaded) {
          expect(options?.maxBytes).toBe(4)
          return new Response('file')
        }
        if (url === redirect) return Response.redirect(foreign)
        if (url === mismatched) return new Response('same')
        if (url === expired) return new Response('private permission response', { status: 403 })
        throw new Error('Unexpected attachment origin')
      },
    })
    expect(calls).toEqual([downloaded, redirect, mismatched, expired])
    expect(JSON.parse(archive).attachmentFiles).toEqual([
      { url: local, data: Buffer.from('retained').toString('base64'), sha256: createHash('sha256').update('retained').digest('hex') },
      { url: downloaded, data: Buffer.from('file').toString('base64'), sha256: createHash('sha256').update('file').digest('hex') },
    ])
    expect(summary.files).toBe(2)
    expect(summary.attachmentFailures).toEqual([
      { conversationId: '12345', partId: null, index: 2, reason: 'request_refused' },
      { conversationId: '12345', partId: null, index: 3, reason: 'size_mismatch' },
      { conversationId: '12345', partId: null, index: 4, reason: 'download_failed' },
      { conversationId: '12345', partId: null, index: 5, reason: 'host_not_allowed' },
      { conversationId: '12345', partId: null, index: 6, reason: 'capture_limit' },
      { conversationId: '12345', partId: null, index: 7, reason: 'host_not_allowed' },
      { conversationId: '12345', partId: 'note-1', index: 1, reason: 'download_failed' },
      { conversationId: '12345', partId: 'note-1', index: 2, reason: 'host_not_allowed' },
      { conversationId: '12345', partId: 'note-1', index: 3, reason: 'host_not_allowed' },
    ])
    expect(JSON.stringify(summary)).not.toContain('https://')
    expect(archive).not.toContain('controlled-read-token')
    expect(archive).not.toContain('private permission response')
  }
  finally { await rm(directory, { recursive: true, force: true }) }
})

test('checks every size declaration that reuses a reviewed local file', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'intercom-shared-file-'))
  try {
    await writeFile(join(directory, 'local.txt'), 'retained')
    const url = 'https://downloads.intercomcdn.com/private.txt'
    await expect(captureIntercomBundle({
      conversations: ['12345'], files: [{ conversationId: '12345', index: 0, path: 'local.txt' }],
    }, {
      token: 'test-token', directory, downloadAttachments: true,
      async transport() {
        const source = { attachments: [{ url, filesize: 8 }] }
        const parts = [{ id: 'note-1', attachments: [{ url, filesize: 7 }] }]
        return Response.json({ id: '12345', source, conversation_parts: { conversation_parts: parts, total_count: 1, pages: { page: 1, per_page: 100, total_pages: 1, next: null } } })
      },
      async fetchAttachment() { throw new Error('Reviewed bytes take precedence') },
    })).rejects.toThrow('The reviewed file size disagrees with the source at position ["12345","note-1",0].')
  }
  finally { await rm(directory, { recursive: true, force: true }) }
})

test('reserves transfer slots for every reference to retained bytes', async () => {
  const reused = 'https://downloads.intercomcdn.com/reused.txt'
  const overflow = 'https://downloads.intercomcdn.com/overflow.txt'
  const calls: string[] = []
  const { archive, summary } = await captureIntercomBundle({ conversations: ['12345'] }, {
    token: 'test-token', directory: tmpdir(), downloadAttachments: true,
    async transport() {
      const source = { attachments: [{ url: reused }, { url: overflow }] }
      const parts = Array.from({ length: 10 }, (_, index) => ({
        id: String(index), attachments: Array.from({ length: index === 9 ? 9 : 10 }, () => ({ url: reused })),
      }))
      return Response.json({ id: '12345', source, conversation_parts: { conversation_parts: parts, total_count: 10, pages: { page: 1, per_page: 100, total_pages: 1, next: null } } })
    },
    async fetchAttachment(url) {
      calls.push(url)
      return new Response('file')
    },
  })
  expect(calls).toEqual([reused])
  expect(JSON.parse(archive).attachmentFiles).toHaveLength(1)
  expect(summary.attachmentFailures).toEqual([{ conversationId: '12345', partId: null, index: 1, reason: 'capture_limit' }])
})

test('only temporary signing fields on regional Intercom downloads can rotate', () => {
  for (const host of ['downloads.intercomcdn.com', 'tenant.intercom-attachments-1.com', 'tenant.intercom-attachments.eu', 'downloads.au.intercomcdn.com']) {
    const path = `https://${host}/i/o/example.txt`
    const signed = path + '?expires=100&signature=one&req=a&version=1'
    expect(attachmentIdentity(signed)).toBe(path + '?version=1')
    expect(attachmentIdentity(path + '?version=2&expires=200&signature=two')).not.toBe(attachmentIdentity(signed))
    expect(attachmentIdentity(path)).toBeUndefined()
    expect(attachmentIdentity(signed.replace(host, host + '.example.test'))).toBeUndefined()
  }
})
