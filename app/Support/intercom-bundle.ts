import { fail } from './errors'

export const intercomBundleLimits = {
  bytes: 10_000_000,
  records: 5000,
  attachmentFiles: 100,
  maximumConversationParts: 500,
  maximumPaginatedParts: 5000,
} as const

export function intercomNextPage(value: unknown): number | null {
  if (value === null) return null
  if (Number.isSafeInteger(value) && Number(value) > 0) return Number(value)
  if (value && typeof value === 'object' && 'page' in value && Number.isSafeInteger(value.page) && Number(value.page) > 0)
    return Number(value.page)
  const cursor = typeof value === 'string' ? URL.parse(value) : null
  if (cursor) {
    const partFilters = ['include_part_types', 'exclude_part_types', 'parts_created_after', 'parts_created_before']
    if (partFilters.some(name => cursor.searchParams.has(name)))
      fail(422, 'incomplete_source_history', 'A source page cursor filters conversation parts. Retrieve every unfiltered page.')
    const pages = cursor.searchParams.getAll('page')
    const page = Number(pages[0])
    if (pages.length === 1 && Number.isSafeInteger(page) && page > 0) return page
  }
  fail(422, 'incomplete_source_history', 'Conversation page continuation must identify the next numbered page.')
}

export const attachmentHosts = {
  us: /^(?:downloads\.intercomcdn\.com|(?:[a-z0-9-]+\.)+intercom-attachments-[1-9]\.com)$/,
  eu: /^(?:downloads\.intercomcdn\.eu|(?:[a-z0-9-]+\.)+intercom-attachments\.eu)$/,
  au: /^(?:downloads\.au\.intercomcdn\.com|(?:[a-z0-9-]+\.)+au\.intercom-attachments\.com)$/,
}

// Signed URLs rotate between exports. Keep the origin, object path and all
// non-signing parameters in the identity. This never authorizes a download.
export function attachmentIdentity(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return
  if (!Object.values(attachmentHosts).some(pattern => pattern.test(url.hostname))) return
  const query = url.searchParams
  if (!query.get('signature') || !/^\d+$/.test(query.get('expires') ?? '')) return
  for (const key of ['signature', 'expires', 'req']) query.delete(key)
  return url.href
}
