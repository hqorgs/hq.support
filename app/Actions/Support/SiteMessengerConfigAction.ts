import { Action } from '@stacksjs/actions/runtime'
import process from 'node:process'

const UUID_RE = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

export default new Action({
  name: 'SiteMessengerConfigAction',
  description: 'Return the configured public HQ.support site messenger project ID',
  method: 'GET',
  apiResponse: false,

  async handle() {
    const project = process.env.SUPPORT_SITE_MESSENGER_PROJECT_ID?.trim()
    const configured = project && UUID_RE.test(project)
    return Response.json(
      { project: configured ? project : null },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  },
})
