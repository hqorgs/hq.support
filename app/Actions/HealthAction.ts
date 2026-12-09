import { Action } from '@stacksjs/actions/runtime'

export default new Action({
  name: 'HealthAction',
  description: 'Liveness health check for HQ.support',
  method: 'GET',
  apiResponse: false,

  async handle() {
    return Response.json(
      { status: 'ok', service: 'hq.support' },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  },
})
