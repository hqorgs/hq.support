import { createHash } from 'node:crypto'
import { link, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fetchPublicUrl, OutboundUrlError } from '@stacksjs/security'
import { intercomBundleLimits as limits, intercomNextPage } from './intercom-bundle'

const hosts = { us: 'https://api.intercom.io', eu: 'https://api.eu.intercom.io', au: 'https://api.au.intercom.io' }
type Region = keyof typeof hosts
const attachmentHosts = {
  us: /^(?:downloads\.intercomcdn\.com|(?:[a-z0-9-]+\.)+intercom-attachments-[1-9]\.com)$/,
  eu: /^(?:downloads\.intercomcdn\.eu|(?:[a-z0-9-]+\.)+intercom-attachments\.eu)$/,
  au: /^(?:downloads\.au\.intercomcdn\.com|(?:[a-z0-9-]+\.)+au\.intercom-attachments\.com)$/,
} satisfies Record<Region, RegExp>

const pageSize = 100
const maximumPages = limits.maximumPaginatedParts / pageSize
const maximumInventoryRecords = 50_000
const conversationIdPattern = /^\d{1,200}$/
const sourceId = /^[a-z\d_.:-]{1,200}$/i
type RecordValue = Record<string, unknown>
type Transport = (url: URL, init: RequestInit) => Promise<Response>
type Location = { conversationId: string, partId: string | null, index: number }
type AttachmentReference = { location: Location, url: string | null, size: unknown }
type AttachmentFile = { url: string, data: string, sha256: string }
type AttachmentFailure = 'host_not_allowed' | 'request_refused' | 'download_failed' | 'size_mismatch' | 'capture_limit'

function attachmentTarget(value: string, region: Region) {
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || !attachmentHosts[region].test(url.hostname)) return null
  return url
}

async function readRemoteAttachment(url: URL, size: number | undefined, maxBytes: number, fetchAttachment: typeof fetchPublicUrl): Promise<Uint8Array | AttachmentFailure> {
  try {
    const response = await fetchAttachment(url.href, { method: 'GET', credentials: 'omit', headers: { accept: 'application/octet-stream' } }, {
      maxBytes, maxRedirects: 0, timeoutMs: 15_000,
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      return response.status >= 300 && response.status < 400 ? 'request_refused' : 'download_failed'
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (size !== undefined && bytes.length !== size) return 'size_mismatch'
    if (!bytes.length) return 'download_failed'
    if (bytes.length > maxBytes) return 'capture_limit'
    return bytes
  }
  catch (error) {
    if (error instanceof OutboundUrlError) {
      if (error.reason === 'too-large') return size === undefined ? 'capture_limit' : 'size_mismatch'
      return 'request_refused'
    }
    return 'download_failed'
  }
}

function record(value: unknown): RecordValue {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as RecordValue
  throw new Error('Expected an Intercom object.')
}

function ids(value: unknown, pattern: RegExp, label: string): string[] {
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string' || id === '.' || id === '..' || !pattern.test(id)) || new Set(value).size !== value.length)
    throw new Error(`${label} must contain unique Intercom ID strings.`)
  return value
}

function attachmentKey(location: Location) {
  return JSON.stringify([location.conversationId, location.partId, location.index])
}

function intercomRegion(value: unknown): Region {
  if (typeof value !== 'string' || !Object.hasOwn(hosts, value)) throw new Error('Intercom region must be us, eu, or au.')
  return value as Region
}

function capturePlan(input: unknown) {
  const { region: requestedRegion = 'us', conversations, contacts = [], files = [] } = record(input)
  const region = intercomRegion(requestedRegion)
  const conversationIds = ids(conversations, conversationIdPattern, 'conversations')
  const contactIds = ids(contacts, sourceId, 'contacts')
  if (!conversationIds.length || conversationIds.length + contactIds.length > limits.records)
    throw new Error(`Select at least one conversation and at most ${limits.records} total records per capture.`)
  if (!Array.isArray(files) || files.length > limits.attachmentFiles)
    throw new Error(`Select at most ${limits.attachmentFiles} local attachment files per capture.`)
  const selections = new Map<string, string>()
  for (const value of files) {
    const { conversationId, partId = null, index, path } = record(value)
    if (typeof conversationId !== 'string' || !conversationIds.includes(conversationId)
      || (partId !== null && (typeof partId !== 'string' || !sourceId.test(partId)))
      || typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0
      || typeof path !== 'string' || !path.trim()) throw new Error('Each file must identify a selected conversation, part, index and local path.')
    const key = attachmentKey({ conversationId, partId, index })
    if (selections.has(key)) throw new Error('A source attachment position may appear only once in a capture plan.')
    selections.set(key, path)
  }
  return { region, conversationIds, contactIds, selections }
}

async function readIntercomObject(response: Response) {
  if (!response.body) throw new Error('Intercom returned no response body.')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limits.bytes) throw new Error('An Intercom response exceeds the migration bundle size limit.')
      chunks.push(value)
    }
  }
  finally { await reader.cancel() }
  try { return record(JSON.parse(Buffer.concat(chunks).toString('utf8'))) }
  catch { throw new Error('Intercom returned an invalid JSON object.') }
}

function intercomReader(region: Region, token: string, transport: Transport = globalThis.fetch) {
  if (!token || !/^\S+$/.test(token)) throw new Error('Supply the Intercom access token through INTERCOM_ACCESS_TOKEN.')
  return async (path: string, query: Record<string, string>) => {
    const url = new URL(`/${path}`, hosts[region])
    url.search = new URLSearchParams(query).toString()
    const response = await transport(url, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { accept: 'application/json', authorization: `Bearer ${token}`, 'Intercom-Version': '2.18' },
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`Intercom ${path} returned HTTP ${response.status}.`)
    }
    return await readIntercomObject(response)
  }
}

export async function inventoryIntercomConversations(requestedRegion: unknown, { token, transport }: { token: string, transport?: Transport }) {
  const region = intercomRegion(requestedRegion)
  const read = intercomReader(region, token, transport)
  const conversations = new Set<string>()
  const cursors = new Set<string>()
  let cursor: string | undefined
  let expectedCount: number | undefined
  let page = 0
  while (true) {
    page++
    const list = await read('conversations', { per_page: String(pageSize), ...(cursor ? { starting_after: cursor } : {}) })
    const count = list.total_count
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || count > maximumInventoryRecords)
      throw new Error(`Intercom inventory requires a total count from 0 to ${maximumInventoryRecords}.`)
    if (expectedCount !== undefined && count !== expectedCount) throw new Error('Intercom inventory changed while it was being listed. Take a fresh inventory.')
    expectedCount = count
    if (list.type !== 'conversation.list' || !Array.isArray(list.conversations) || list.conversations.length > pageSize)
      throw new Error('Intercom returned an invalid conversation list.')
    for (const item of list.conversations) {
      const { id } = record(item)
      if (typeof id !== 'string' || !conversationIdPattern.test(id)) throw new Error('Intercom returned an invalid conversation ID.')
      if (conversations.has(id)) throw new Error('Intercom inventory repeated a conversation ID. Take a fresh inventory.')
      conversations.add(id)
    }
    const lastPage = Math.max(1, Math.ceil(count / pageSize))
    const pages = list.pages == null && page === 1 && lastPage === 1 ? {} : record(list.pages)
    if ((pages.page !== undefined && pages.page !== page) || (pages.per_page !== undefined && Number(pages.per_page) !== pageSize)
      || (pages.total_pages !== undefined && pages.total_pages !== lastPage && !(count === 0 && pages.total_pages === 0)))
      throw new Error('Intercom returned inconsistent conversation list pages.')
    if (page >= lastPage) {
      if (pages.next != null || conversations.size !== count) throw new Error('Intercom inventory did not match its declared count.')
      break
    }
    const next = record(pages.next)
    const after = next.starting_after
    if (next.page !== page + 1 || typeof after !== 'string' || !after || after.length > 4096 || /\s/.test(after) || cursors.has(after)
      || conversations.size !== page * pageSize)
      throw new Error('Intercom did not provide a complete conversation list cursor sequence.')
    cursors.add(after)
    cursor = after
  }

  const plan = { region, conversations: [...conversations] }
  const archive = JSON.stringify(plan)
  if (Buffer.byteLength(archive) > limits.bytes) throw new Error('Intercom conversation ID inventory exceeds the plan size limit.')
  return { archive, summary: { region, conversations: conversations.size, pages: page } }
}

export async function captureIntercomBundle(input: unknown, { token, directory, transport, downloadAttachments = false, fetchAttachment }: {
  token: string, directory: string, transport?: Transport, downloadAttachments?: boolean, fetchAttachment?: typeof fetchPublicUrl,
}) {
  const plan = capturePlan(input)
  const read = intercomReader(plan.region, token, transport)
  let retainedBytes = 0
  function reserveBytes(value: unknown) {
    retainedBytes += Buffer.byteLength(JSON.stringify(value))
    if (retainedBytes > limits.bytes) throw new Error('Split the selection into smaller migration bundles.')
  }
  async function retrieve(path: string, id: string, query: Record<string, string>) {
    const result = await read(`${path}/${encodeURIComponent(id)}`, query)
    if (String(result.id) !== id) throw new Error(`Intercom returned a different record for ${path}/${id}.`)
    reserveBytes(result)
    return result
  }

  const locations = new Map<string, AttachmentReference>()
  function rememberAttachments(message: unknown, conversationId: string, partId: string | null) {
    if (!message || typeof message !== 'object' || !('attachments' in message) || !Array.isArray(message.attachments)) return
    for (const [index, attachment] of message.attachments.entries()) {
      const metadata = attachment && typeof attachment === 'object' && !Array.isArray(attachment) ? attachment as RecordValue : {}
      const url = typeof metadata.url === 'string' && /^https?:\/\//i.test(metadata.url) && metadata.url.length <= 4096 ? metadata.url : null
      if (!url && !downloadAttachments) continue
      const location = { conversationId, partId, index }
      locations.set(attachmentKey(location), { location, url, size: metadata.filesize })
    }
  }

  const contacts = []
  for (const id of plan.contactIds) contacts.push(await retrieve('contacts', id, { escape_identity: 'false' }))
  const conversations = []
  for (const id of plan.conversationIds) {
    const pages: { page: number, response: RecordValue }[] = []
    let page = 1
    let totalPages: number | undefined
    while (true) {
      const response = await retrieve('conversations', id, { page: String(page), per_page: String(pageSize), display_as: 'plaintext' })
      const container = record(response.conversation_parts)
      const paging = record(container.pages)
      if (Number(paging.page) !== page || !Array.isArray(container.conversation_parts))
        throw new Error(`Intercom conversations/${id} returned unexpected page metadata.`)
      const parts = container.conversation_parts
      const next = intercomNextPage(paging.next)
      const last = next === null
      const declaredPages = Number(paging.total_pages)
      const empty = page === 1 && parts.length === 0 && declaredPages === 0
      const completeParts = Number(paging.per_page) === pageSize && Number(container.total_count) === parts.length
        && (last ? parts.length <= pageSize : parts.length === pageSize)
      const stablePageCount = Number.isSafeInteger(declaredPages) && declaredPages <= maximumPages
        && (empty || declaredPages >= page) && (totalPages === undefined || totalPages === declaredPages)
      const completeCursor = last ? empty || page === declaredPages : next === page + 1 && next <= declaredPages
      if (!completeParts || !stablePageCount || !completeCursor)
        throw new Error(`Intercom conversations/${id} did not provide a complete bounded page sequence.`)
      totalPages = declaredPages
      pages.push({ page, response })
      if (page === 1) rememberAttachments(response.source, id, null)
      for (const item of parts) {
        const part = record(item)
        rememberAttachments(part, id, String(part.id))
      }
      if (last) break
      // Build the next request on the chosen Intercom host. Provider cursors
      // are retained as evidence, and cannot redirect the bearer token.
      page = next
    }
    conversations.push({ pages })
  }

  const bundle = { version: 1, provider: 'intercom', format: 'plaintext', contacts, conversations, attachmentFiles: [] as AttachmentFile[] }
  retainedBytes = Buffer.byteLength(JSON.stringify(bundle))
  const references = new Map<string, AttachmentReference[]>()
  for (const source of locations.values()) {
    if (source.url === null) continue
    const related = references.get(source.url)
    if (related) related.push(source)
    else references.set(source.url, [source])
  }

  const attachmentFiles = new Map<string, AttachmentFile>()
  let transferCount = 0
  let transferBytes = 0
  function transferBudget(count: number) {
    if (transferCount + count > limits.attachmentFiles) return 0
    return Math.floor((limits.bytes - transferBytes) / count)
  }
  function retainAttachment(url: string, bytes: Uint8Array, count: number) {
    const supplied = { url, data: Buffer.from(bytes).toString('base64'), sha256: createHash('sha256').update(bytes).digest('hex') }
    const previous = attachmentFiles.get(url)
    if (previous) {
      if (previous.sha256 !== supplied.sha256) throw new Error('One source attachment URL was supplied with conflicting bytes.')
      return
    }
    if (downloadAttachments && bytes.length > transferBudget(count))
      throw new Error('Split the selection into smaller migration bundles to retain the reviewed attachment files.')
    transferCount += count
    transferBytes += count * bytes.length
    if (attachmentFiles.size) retainedBytes++ // Comma separating two archive entries.
    reserveBytes(supplied)
    attachmentFiles.set(url, supplied)
  }

  for (const [key, filename] of plan.selections) {
    const source = locations.get(key)
    if (!source?.url) throw new Error(`No source attachment matches position ${key}.`)
    const related = references.get(source.url)!
    const file = Bun.file(resolve(directory, filename))
    const fileSize = file.size
    if (fileSize < 1 || fileSize > limits.bytes)
      throw new Error(`The local file at position ${key} is missing or exceeds the size limit.`)
    const mismatch = related.find(item => item.size != null && item.size !== fileSize)
    if (mismatch) throw new Error(`The reviewed file size disagrees with the source at position ${attachmentKey(mismatch.location)}.`)
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes.length !== fileSize) throw new Error(`The local file at position ${key} changed during capture.`)
    retainAttachment(source.url, bytes, related.length)
  }

  const failures = new Map<string, AttachmentFailure>()
  if (downloadAttachments) {
    let attempts = 0
    for (const [url, related] of references) {
      if (attachmentFiles.has(url)) continue
      const target = attachmentTarget(url, plan.region)
      const sizes = [...new Set(related.map(source => source.size).filter(size => size != null))]
      const size = sizes[0]
      const overhead = Buffer.byteLength(JSON.stringify({ url, data: '', sha256: '0'.repeat(64) })) + (attachmentFiles.size ? 1 : 0)
      const archiveBudget = Math.floor((limits.bytes - retainedBytes - overhead) / 4) * 3
      const budget = Math.min(archiveBudget, transferBudget(related.length))
      let failure: AttachmentFailure | undefined
      if (!target) failure = 'host_not_allowed'
      else if (sizes.length > 1 || (size !== undefined && (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1))) failure = 'size_mismatch'
      else if (attempts >= limits.attachmentFiles || budget < 1 || (typeof size === 'number' && size > budget)) failure = 'capture_limit'
      else {
        attempts++
        const expected = typeof size === 'number' ? size : undefined
        const result = await readRemoteAttachment(target, expected, expected ?? budget, fetchAttachment ?? fetchPublicUrl)
        if (typeof result === 'string') failure = result
        else retainAttachment(url, result, related.length)
      }
      if (failure) failures.set(url, failure)
    }
  }

  bundle.attachmentFiles = [...attachmentFiles.values()]
  const archive = JSON.stringify(bundle)
  if (Buffer.byteLength(archive) > limits.bytes) throw new Error('Split the selection into smaller migration bundles.')
  const missing = [...locations.values()].filter(item => item.url === null || !attachmentFiles.has(item.url))
  const attachmentFailures = downloadAttachments ? missing.map(item => ({ ...item.location, reason: item.url === null ? 'host_not_allowed' : failures.get(item.url)! })) : undefined
  const summary = { contacts: contacts.length, conversations: conversations.length, files: attachmentFiles.size, missingAttachments: missing.map(item => item.location) }
  return { archive, summary: { ...summary, ...(attachmentFailures ? { attachmentFailures } : {}) } }
}

export async function writeIntercomCapture(output: string, archive: string) {
  const destination = resolve(output)
  const directory = await mkdtemp(join(dirname(destination), '.intercom-capture-'))
  try {
    const temporary = join(directory, 'archive.json')
    await writeFile(temporary, archive, { mode: 0o600, flag: 'wx' })
    await link(temporary, destination)
  }
  finally { await rm(directory, { recursive: true, force: true }) }
}
