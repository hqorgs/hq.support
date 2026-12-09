import { Action } from '@stacksjs/actions/runtime'
import { createCsrfCookie, csrfCookieToken, generateCsrfToken } from '@stacksjs/defaults/app/Middleware/Csrf.ts'

export default new Action({
  name: 'CsrfTokenAction',
  description: 'Return the current CSRF token and set the companion cookie',
  method: 'GET',
  apiResponse: false,

  async handle(request) {
    const rawRequest = request as unknown as Request
    const token = csrfCookieToken(rawRequest) || generateCsrfToken()
    return Response.json(
      { token },
      {
        headers: {
          'Cache-Control': 'no-store',
          'Set-Cookie': createCsrfCookie(rawRequest, token),
        },
      },
    )
  },
})
