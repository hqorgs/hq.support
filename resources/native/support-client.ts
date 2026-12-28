import type { LocalDiscoverySnapshot } from './desktop-sync'
import {
  deleteLocalProject,
  fetchLocalDiscoverySnapshot,
  notifyOtherWindows,
  openNativeSettingsWindow,
  postSaveLocalProject,
  postSelectLocalProject,
  readCraftStorage,
  saveDesktopDiscoverySettings,
  writeCraftStorage,
} from './desktop-sync'

export interface SupportProfile {
  id: string
  name: string
  url: string
  project: string
  readKey: string
  source?: 'saved' | 'stacks' | 'env'
  localPath?: string
  envFile?: string
  createdAt: string
}

export interface SupportConversation {
  id: string
  subject: string
  customerName: string
  customerEmail: string
  status: string
  channel: string
  priority: string
  updatedAt: string
  preview: string
  /** Customer messages the agent has not read yet. */
  unreadCount: number
  /** Present only when the workspace routes conversations to people. */
  assigneeId: string
}

export interface SupportUsageMeter {
  label: string
  used: number
  limit: number | null
}

export interface SupportConnectSession {
  host: string
  code: string
  approveUrl: string
}

export const DEFAULT_SUPPORT_URL = 'https://hq.support'
const STORAGE_KEY = 'hqsupport.native.profiles.v1'

interface StoredProfiles {
  activeId: string
  profiles: SupportProfile[]
}

function craftHandle(): any {
  return (globalThis as Record<string, any>).craft ?? null
}

function readRawStorage(key: string): string | null {
  return readCraftStorage(key)
}

function writeRawStorage(key: string, value: string): void {
  writeCraftStorage(key, value)
}

export function normalizeSupportHost(raw: string | undefined | null): string {
  const trimmed = String(raw ?? '').trim() || DEFAULT_SUPPORT_URL
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  const parsed = new URL(withProto)
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    throw new Error('URL must start with https:// or http://')
  return parsed.origin
}

export function maskSupportKey(key: string): string {
  const k = key.trim()
  if (k.length <= 12)
    return k ? `${k.slice(0, 4)}...` : ''
  return `${k.slice(0, 10)}...${k.slice(-4)}`
}

export function loadProfiles(): StoredProfiles {
  const raw = readRawStorage(STORAGE_KEY)
  if (!raw)
    return { activeId: '', profiles: [] }
  try {
    const parsed = JSON.parse(raw) as Partial<StoredProfiles>
    const profiles = Array.isArray(parsed.profiles) ? parsed.profiles.filter(p => p && p.id && p.url && p.readKey) : []
    const activeId = parsed.activeId && profiles.some(p => p.id === parsed.activeId)
      ? parsed.activeId
      : (profiles[0]?.id ?? '')
    return { activeId, profiles }
  }
  catch {
    return { activeId: '', profiles: [] }
  }
}

export function saveProfiles(store: StoredProfiles): void {
  writeRawStorage(STORAGE_KEY, JSON.stringify(store))
}

export function activeProfile(): SupportProfile | null {
  const store = loadProfiles()
  return store.profiles.find(p => p.id === store.activeId) ?? store.profiles[0] ?? null
}

export function upsertProfile(input: { url: string, project: string, readKey: string, name?: string }): SupportProfile {
  const url = normalizeSupportHost(input.url)
  const project = input.project.trim()
  const readKey = input.readKey.trim()
  const name = (input.name ?? '').trim() || project || new URL(url).hostname
  const store = loadProfiles()
  const existing = store.profiles.find(p => p.url === url && p.project === project && p.readKey === readKey)
  if (existing) {
    existing.readKey = readKey
    existing.name = name
    existing.source = 'saved'
    store.activeId = existing.id
    saveProfiles(store)
    void postSaveLocalProject({ url, project, readKey, name })
    notifyOtherWindows({ type: 'hq:sync', reason: 'saved' })
    return existing
  }
  const created: SupportProfile = {
    id: `hqs-${Date.now().toString(36)}`,
    name,
    url,
    project,
    readKey,
    source: 'saved',
    createdAt: new Date().toISOString(),
  }
  store.profiles.push(created)
  store.activeId = created.id
  saveProfiles(store)
  void postSaveLocalProject({ url, project, readKey, name })
  notifyOtherWindows({ type: 'hq:sync', reason: 'saved' })
  return created
}

export function selectProfile(id: string): SupportProfile | null {
  const store = loadProfiles()
  const target = store.profiles.find(p => p.id === id)
  if (!target)
    return null
  store.activeId = target.id
  saveProfiles(store)
  void postSelectLocalProject(target.id)
  notifyOtherWindows({ type: 'hq:sync', reason: 'selected' })
  return target
}

export function removeProfile(id?: string): void {
  const store = loadProfiles()
  const targetId = id || store.activeId
  store.profiles = store.profiles.filter(p => p.id !== targetId)
  store.activeId = store.profiles[0]?.id ?? ''
  saveProfiles(store)
  if (targetId)
    void deleteLocalProject(targetId)
  notifyOtherWindows({ type: 'hq:sync', reason: 'removed' })
}

function mergeDiscoveredProfiles(snapshot: LocalDiscoverySnapshot): StoredProfiles {
  const existing = loadProfiles()
  const manualOnly = existing.profiles.filter(p => !p.source || p.source === 'saved')
  const merged: SupportProfile[] = []
  const seen = new Set<string>()

  for (const raw of snapshot.profiles) {
    if (!raw.url || !raw.readKey)
      continue
    const key = `${raw.url}|${raw.project || ''}|${raw.readKey}`
    if (seen.has(key))
      continue
    seen.add(key)
    merged.push({
      id: raw.id,
      name: raw.name,
      url: raw.url,
      project: raw.project || '',
      readKey: raw.readKey,
      source: raw.source ?? 'env',
      localPath: raw.localPath,
      envFile: raw.envFile,
      createdAt: raw.updatedAt || raw.createdAt || new Date().toISOString(),
    })
  }
  for (const p of manualOnly) {
    const key = `${p.url}|${p.project || ''}|${p.readKey}`
    if (seen.has(key))
      continue
    seen.add(key)
    merged.push({ ...p, source: 'saved' })
  }

  const preferredId = existing.activeId && merged.some(p => p.id === existing.activeId)
    ? existing.activeId
    : (snapshot.activeProfileId && merged.some(p => p.id === snapshot.activeProfileId)
        ? snapshot.activeProfileId
        : (merged[0]?.id ?? ''))

  const next: StoredProfiles = { activeId: preferredId, profiles: merged }
  saveProfiles(next)
  return next
}

export async function syncLocalSupportProjects(forceRescan = false): Promise<{
  store: StoredProfiles
  snapshot: LocalDiscoverySnapshot
}> {
  const snapshot = await fetchLocalDiscoverySnapshot(forceRescan)
  if (!snapshot.agentAvailable)
    return { store: loadProfiles(), snapshot }
  return { store: mergeDiscoveredProfiles(snapshot), snapshot }
}

export async function updateSupportDiscoverySettings(input: {
  autoScan?: boolean
  scanRoots?: string[]
  refreshIntervalSec?: number
  resetRoots?: boolean
}): Promise<{ store: StoredProfiles, snapshot: LocalDiscoverySnapshot }> {
  const snapshot = await saveDesktopDiscoverySettings(input)
  const store = snapshot.agentAvailable ? mergeDiscoveredProfiles(snapshot) : loadProfiles()
  notifyOtherWindows({ type: 'hq:sync', reason: 'settings' })
  return { store, snapshot }
}

export function openSupportSettings(pane?: string): boolean {
  return openNativeSettingsWindow('HQ.support', pane)
}

export function triggerHaptic(kind: 'selection' | 'success' | 'error' = 'selection'): void {
  try {
    const haptics = craftHandle()?.haptics
    if (!haptics)
      return
    if (kind === 'selection' && haptics.selection)
      haptics.selection()
    else if (kind === 'success' && haptics.notification)
      haptics.notification('success')
    else if (kind === 'error' && haptics.notification)
      haptics.notification('error')
  }
  catch {}
}

export function openExternalUrl(url: string): void {
  try {
    const craft = craftHandle()
    if (craft?.browser?.open) {
      craft.browser.open(url)
      return
    }
    if (craft?.shell?.openExternal) {
      craft.shell.openExternal(url)
      return
    }
    if (typeof window !== 'undefined' && window.open)
      window.open(url, '_blank')
  }
  catch {}
}

export function readEventText(e: unknown): string {
  if (typeof e === 'string')
    return e
  const obj = e as { value?: string, text?: string, target?: { value?: string } } | null
  return String(obj?.value ?? obj?.text ?? obj?.target?.value ?? '')
}

async function apiGet(host: string, path: string, readKey: string, fetcher: typeof fetch = globalThis.fetch): Promise<{ ok: boolean, status: number, body: any }> {
  const res = await fetcher(`${host}${path}`, {
    headers: { Authorization: `Bearer ${readKey}`, Accept: 'application/json' },
  })
  const body = await res.json().catch(() => null)
  return { ok: res.ok, status: res.status, body }
}

export function normalizeConversation(raw: Record<string, unknown>): SupportConversation {
  return {
    id: String(raw.id ?? ''),
    subject: String(raw.subject ?? raw.title ?? 'Conversation'),
    customerName: String(raw.customer_name ?? raw.customerName ?? raw.contact_name ?? 'Customer'),
    customerEmail: String(raw.customer_email ?? raw.customerEmail ?? ''),
    status: String(raw.status ?? 'open').toLowerCase(),
    channel: String(raw.channel ?? 'web').toLowerCase(),
    priority: String(raw.priority ?? 'normal').toLowerCase(),
    updatedAt: String(raw.updated_at ?? raw.updatedAt ?? raw.created_at ?? ''),
    preview: String(raw.last_message_preview ?? raw.preview ?? raw.body ?? ''),
    unreadCount: Math.max(0, Number(raw.unread_count ?? raw.unreadCount ?? 0) || 0),
    assigneeId: raw.assignee_id == null || raw.assignee_id === '' || raw.assignee_id === '0' || raw.assignee_id === 'null' ? '' : String(raw.assignee_id),
  }
}

export function parseUsageMeters(payload: any): SupportUsageMeter[] {
  const list = Array.isArray(payload?.meters) ? payload.meters : (Array.isArray(payload?.usage) ? payload.usage : null)
  if (!list)
    return []
  return list.map((m: any) => ({
    label: String(m.label ?? m.name ?? m.key ?? 'Meter'),
    used: Number(m.used ?? m.current ?? 0) || 0,
    limit: m.limit != null ? Number(m.limit) : null,
  }))
}

export async function verifyAndSaveKey(
  urlInput: string,
  project: string,
  readKey: string,
  name?: string,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<{ profile: SupportProfile, usage: SupportUsageMeter[] }> {
  const host = normalizeSupportHost(urlInput)
  const proj = project.trim() || 'default'
  const key = readKey.trim()
  if (!key)
    throw new Error('HQ.support API key is required.')
  const check = await apiGet(host, '/api/v1/usage', key, fetcher)
  if (!check.ok) {
    if (check.status === 401)
      throw new Error('HQ.support rejected that API key.')
    throw new Error(check.body?.error || `Could not reach HQ.support (HTTP ${check.status}).`)
  }
  return { profile: upsertProfile({ url: host, project: proj, readKey: key, name }), usage: parseUsageMeters(check.body) }
}

export async function startBrowserConnect(
  urlInput: string,
  appLabel = 'HQ.support Native',
  fetcher: typeof fetch = globalThis.fetch,
): Promise<SupportConnectSession> {
  const host = normalizeSupportHost(urlInput)
  const res = await fetcher(`${host}/api/cli/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ app: appLabel }),
  })
  const body = await res.json().catch(() => null) as any
  if (!res.ok || !body?.code)
    throw new Error(body?.error || `Connect request failed (HTTP ${res.status}).`)
  const code = String(body.code)
  return { host, code, approveUrl: String(body.approveUrl || `${host}/connect/${code}`) }
}

export async function pollBrowserConnect(
  session: SupportConnectSession,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<{ status: 'pending' | 'approved' | 'expired', profile?: SupportProfile }> {
  const res = await fetcher(`${session.host}/api/cli/connect/${encodeURIComponent(session.code)}`, {
    headers: { Accept: 'application/json' },
  })
  const body = await res.json().catch(() => null) as any
  if (!res.ok)
    return { status: res.status === 404 || res.status === 410 ? 'expired' : 'pending' }
  const readKey = String(body?.readKey || body?.read_key || body?.token || '').trim()
  if (readKey) {
    const project = String(body?.project || body?.projectSlug || 'default')
    const profile = upsertProfile({
      url: session.host,
      project,
      readKey,
      name: body?.projectName || body?.workspaceName || 'HQ.support',
    })
    return { status: 'approved', profile }
  }
  return { status: body?.status === 'expired' ? 'expired' : 'pending' }
}

export async function fetchSupportDashboard(
  profile: SupportProfile,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<{ conversations: SupportConversation[], usage: SupportUsageMeter[], counts: { total: number, open: number, pending: number, closed: number }, fetchedAt: string }> {
  const [usageRes, convRes] = await Promise.all([
    apiGet(profile.url, '/api/v1/usage', profile.readKey, fetcher),
    apiGet(profile.url, `/api/v1/projects/${encodeURIComponent(profile.project)}/conversations`, profile.readKey, fetcher).catch(() => ({ ok: false, status: 0, body: null })),
  ])
  if (!usageRes.ok)
    throw new Error(usageRes.body?.error || `HQ.support returned HTTP ${usageRes.status}.`)
  const rawList = Array.isArray(convRes.body)
    ? convRes.body
    : (Array.isArray(convRes.body?.conversations) ? convRes.body.conversations : (Array.isArray(convRes.body?.data) ? convRes.body.data : []))
  const conversations: SupportConversation[] = rawList.map((item: any) => normalizeConversation(item))
  const open = conversations.filter(c => c.status === 'open').length
  const pending = conversations.filter(c => c.status === 'pending' || c.status === 'snoozed').length
  const closed = conversations.filter(c => c.status === 'closed' || c.status === 'resolved').length
  return {
    conversations,
    usage: parseUsageMeters(usageRes.body),
    counts: { total: conversations.length, open, pending, closed },
    fetchedAt: new Date().toLocaleTimeString(),
  }
}

export async function sendSupportMessage(
  profile: SupportProfile,
  conversationId: string,
  bodyText: string,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<boolean> {
  const text = bodyText.trim()
  if (!text)
    throw new Error('Reply message cannot be empty.')
  const res = await fetcher(`${profile.url}/api/v1/projects/${encodeURIComponent(profile.project)}/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${profile.readKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ body: text, role: 'agent' }),
  })
  const data = await res.json().catch(() => null) as any
  if (!res.ok)
    throw new Error(data?.error?.message || data?.error || `Could not send reply (HTTP ${res.status}).`)
  return true
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso)
    return 'just now'
  const ts = Date.parse(iso)
  if (Number.isNaN(ts))
    return iso
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000))
  if (sec < 60)
    return `${sec}s ago`
  const min = Math.round(sec / 60)
  if (min < 60)
    return `${min}m ago`
  const hr = Math.round(min / 60)
  if (hr < 24)
    return `${hr}h ago`
  return `${Math.round(hr / 24)}d ago`
}

export function formatCount(n: number): string {
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000)
    return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}
