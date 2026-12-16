import { Action } from '@stacksjs/actions/runtime'
import { query } from '../../Support/database'
import { acceptingNewConversations } from '../../Support/service'
import { siteMessengerProjectId } from '../../Support/site-messenger-project'

const UUID_RE = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

interface SiteTeamMember {
  name: string
  avatar: string
  role: string
}

export default new Action({
  name: 'SiteMessengerConfigAction',
  description: 'Return the configured public HQ.support site messenger project ID and support team',
  method: 'GET',
  apiResponse: false,

  async handle() {
    const project = siteMessengerProjectId()
    const configured = Boolean(project && UUID_RE.test(project))
    let available = false
    let team: SiteTeamMember[] = []
    if (configured) {
      try {
        const rows = await query(
          `SELECT p.workspace_id, p.anonymous_enabled, u.name, u.avatar, m.role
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
        const first = rows[0]
        if (first?.anonymous_enabled)
          available = await acceptingNewConversations(Number(first.workspace_id))
      }
      catch {
        // Keep existing sessions accessible without revealing billing or database errors.
        available = false
      }
    }
    return Response.json(
      { project: configured ? project : null, team, acceptingNewConversations: available },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  },
})
