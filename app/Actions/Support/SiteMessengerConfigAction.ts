import { Action } from '@stacksjs/actions/runtime'
import { env } from '@stacksjs/env'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { query } from '../../Support/database'

const UUID_RE = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

interface SiteTeamMember {
  name: string
  avatar: string
  role: string
}

let cachedEntrypoint: string | null | undefined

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
    const rawProject = process.env.SUPPORT_SITE_MESSENGER_PROJECT_ID || String((env as Record<string, unknown>).SUPPORT_SITE_MESSENGER_PROJECT_ID || '')
    const project = rawProject.trim()
    const configured = Boolean(project && UUID_RE.test(project))
    let team: SiteTeamMember[] = []
    if (configured) {
      try {
        const rows = await query(
          `SELECT u.name, u.avatar, m.role
           FROM support_projects p
           JOIN support_memberships m ON m.workspace_id = p.workspace_id AND m.status = 'active'
           JOIN users u ON u.id = m.user_id
           WHERE p.public_id = ?
           ORDER BY m.id ASC
           LIMIT 6`,
          [project],
        )
        team = rows
          .map(row => ({
            name: String(row.name || '').trim(),
            avatar: String(row.avatar || '').trim(),
            role: String(row.role || 'agent'),
          }))
          .filter(member => member.name.length > 0)
      }
      catch {
        team = []
      }
    }
    const entrypoint = widgetEntrypoint()
    return Response.json(
      { project: configured ? project : null, team, ...(entrypoint ? { entrypoint } : {}) },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  },
})
