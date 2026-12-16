import { Action } from '@stacksjs/actions/runtime'
import { project } from '../../Support/service'

export default new Action({
  name: 'WidgetCorsPreflightAction',
  description: 'Answer CORS preflight for project-scoped widget endpoints against allowed origins',
  method: 'OPTIONS',
  apiResponse: false,

  async handle(request) {
    try {
      const origin = request.headers.get('origin')
      if (!origin || origin === 'null')
        return new Response(null, { status: 403, headers: { Vary: 'Origin' } })
      const selected = await project(request.getParam('project') || '')
      const allowed: unknown = JSON.parse(String(selected.allowed_origins))
      if (!Array.isArray(allowed) || !allowed.includes(origin))
        return new Response(null, { status: 403, headers: { Vary: 'Origin' } })
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Max-Age': '86400',
          'Vary': 'Origin',
        },
      })
    }
    catch {
      return new Response(null, { status: 403, headers: { Vary: 'Origin' } })
    }
  },
})
