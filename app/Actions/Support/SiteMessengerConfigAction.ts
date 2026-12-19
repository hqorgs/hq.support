import { Action } from '@stacksjs/actions/runtime'
import { env } from '@stacksjs/env'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { one, query } from '../../Support/database'
import { acceptingNewConversations } from '../../Support/service'

const UUID_RE = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

interface SiteTeamMember {
  name: string
  avatar: string
  role: string
}

let cachedEntrypoint: string | null | undefined
let cachedPayload: { project: string, body: Record<string, unknown>, expiresAt: number } | undefined

const SITE_MESSENGER_CACHE_TTL_MS = 15_000

export function invalidateSiteMessengerCache(): void {
  cachedPayload = undefined
}

function widgetEntrypoint(): string | null {
  if (cachedEntrypoint !== undefined) return cachedEntrypoint
  try {
    const manifestPath = resolve(process.cwd(), 'public/widgets/manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { immutableEntrypoint?: string }
    cachedEntrypoint = typeof manifest.immutableEntrypoint === 'string' && manifest.immutableEntrypoint.startsWith('/widgets/')
      ? manifest.immutableEntrypoint
      : null
  }
  catch {
    cachedEntrypoint = null
  }
  return cachedEntrypoint
}

export default new Action({
  name: 'SiteMessengerConfigAction',
  description: 'Return the configured public HQ.support site messenger project ID and support team',
  method: 'GET',
  apiResponse: false,

  async handle() {
    const rawProject = process.env.SUPPORT_SITE_MESSENGER_PROJECT_ID || String((env as unknown as Record<string, unknown>).SUPPORT_SITE_MESSENGER_PROJECT_ID || '')
    const project = rawProject.trim()
    const configured = Boolean(project && UUID_RE.test(project))
    const allowCache = process.env.APP_ENV !== 'test' && process.env.NODE_ENV === 'production'
    const cacheHeader = allowCache ? 'public, max-age=15, stale-while-revalidate=60' : 'no-store'

    if (allowCache && configured && cachedPayload && cachedPayload.project === project && cachedPayload.expiresAt > Date.now()) {
      return Response.json(cachedPayload.body, { headers: { 'Cache-Control': cacheHeader } })
    }

    let team: SiteTeamMember[] = []
    let anonymousEnabled = false
    let available = false
    if (configured) {
      try {
        const projectRow = await one(
          'SELECT workspace_id, anonymous_enabled FROM support_projects WHERE public_id = ? LIMIT 1',
          [project],
        )
        anonymousEnabled = Boolean(projectRow?.anonymous_enabled)
        if (projectRow?.workspace_id) {
          available = anonymousEnabled && await acceptingNewConversations(Number(projectRow.workspace_id))
          const rows = await query(
            `SELECT u.name, u.avatar, m.role
             FROM support_memberships m
             JOIN users u ON u.id = m.user_id
             WHERE m.workspace_id = ? AND m.status = 'active'
             ORDER BY m.id ASC
             LIMIT 6`,
            [projectRow.workspace_id],
          )
          team = rows
            .map(row => ({
              name: String(row.name || '').trim(),
              avatar: String(row.avatar || '').trim(),
              role: String(row.role || 'agent'),
            }))
            .filter(member => member.name.length > 0)
        }
      }
      catch {
        team = []
      }
    }
    const entrypoint = widgetEntrypoint()
    const body = { project: configured ? project : null, anonymousEnabled, acceptingNewConversations: available, team, ...(entrypoint ? { entrypoint } : {}) }
    if (allowCache && configured) {
      cachedPayload = { project, body, expiresAt: Date.now() + SITE_MESSENGER_CACHE_TTL_MS }
    }
    return Response.json(body, { headers: { 'Cache-Control': cacheHeader } })
  },
})
