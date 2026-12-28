import { Action } from '@stacksjs/actions/runtime'
import { config } from '@stacksjs/config'
import { appearanceCookie, cameFromOwnPage, isAppearanceMode, isThemeId, themeCookie } from '../../Support/web-theme'

/**
 * Store a dashboard appearance choice (hqorgs/hq.support#127).
 *
 * The workspace settings picker is a set of plain forms whose buttons submit
 * here, and this answers with a 303 back to the picker. Plain HTML keeps the
 * picker working with no client code, and the next page is themed by the
 * server from its first paint.
 *
 * The choice is a display preference kept in a cookie, so it needs no
 * session. The origin check stops another site from re-theming a visitor.
 */
export default new Action({
  name: 'SaveThemeAction',
  description: 'Save the light or dark Rex theme, or the appearance mode, for the operator dashboard',
  method: 'POST',
  apiResponse: false,

  async handle(request: any) {
    if (!cameFromOwnPage(request, String(config.app.url || '')))
      return new Response('Forbidden', { status: 403 })

    const field = (name: string) => String(request.get?.(name) ?? '')
    const proto = request.headers?.get?.('x-forwarded-proto') || new URL(request.url).protocol.replace(':', '')
    // Secure only over https, so local development on http still keeps the cookie.
    const secure = proto === 'https'

    const mode = field('mode')
    const scheme = field('scheme')
    const theme = field('theme')
    let setCookie: string
    if (mode) {
      if (!isAppearanceMode(mode))
        return new Response('Unknown appearance mode', { status: 422 })
      setCookie = appearanceCookie(mode, secure)
    }
    else {
      if ((scheme !== 'light' && scheme !== 'dark') || !isThemeId(scheme, theme))
        return new Response('Unknown theme', { status: 422 })
      setCookie = themeCookie(scheme, theme, secure)
    }

    return new Response(null, {
      status: 303,
      headers: { 'Location': '/app/settings#appearance', 'Set-Cookie': setCookie, 'Cache-Control': 'no-store' },
    })
  },
})
