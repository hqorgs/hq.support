import { state } from '@stacksjs/stx'
import { createSecurePost } from './secure-post'

/**
 * The client half of the `honeypot` middleware on POST /api/register: what a
 * bot typed into the off-screen input on register.stx (`_hp`) and how long the
 * form was open (`_renderedMs`). The middleware refuses a filled trap (422) and
 * a form sent in under three seconds (429). Inlined rather than imported from
 * the framework's `functions/honeypot`, which CI and deploy builds can't resolve.
 */
function createHoneypot(now: () => number = Date.now) {
  const openedAt = now()
  let value = ''
  return {
    set(next: unknown) { value = typeof next === 'string' ? next : '' },
    fields() { return { _hp: value, _renderedMs: Math.max(0, now() - openedAt) } },
  }
}

export function createSupportAuth(mode: 'login' | 'register', done: () => void) {
  const email = state('')
  const password = state('')
  const name = state('')
  const remember = state(false)
  const code = state('')
  const step = state('credentials')
  const pending = state(false)
  const error = state('')
  let challenge = ''
  const honeypot = createHoneypot()
  const post = createSecurePost('Sign in could not be completed. Please try again.')

  async function submit() {
    if (pending()) return
    pending.set(true)
    error.set('')
    try {
      const secondFactor = step() === 'twofactor'
      const data = await post(secondFactor ? '/api/verify-two-factor-login' : `/api/${mode}`, secondFactor ? { challenge_token: challenge, code: code() } : { email: email().trim(), password: password(), ...(mode === 'register' ? { name: name().trim(), password_confirmation: password(), ...honeypot.fields() } : {}), remember: remember() })
      password.set('')
      code.set('')
      if (data.requires_two_factor && data.challenge_token) {
        challenge = data.challenge_token
        step.set('twofactor')
        return
      }
      // Native Auth Actions set an HttpOnly session cookie. Keep tokens out of browser storage.
      if (!data.user || !(data.access_token || data.token)) throw new Error('The session could not be established. Please sign in again.')
      challenge = ''
      done()
    }
    catch (failure) {
      error.set(failure instanceof Error ? failure.message : 'The server could not be reached. Please retry.')
      if (step() === 'twofactor') {
        challenge = ''
        step.set('credentials')
        password.set('')
        code.set('')
      }
    }
    finally { pending.set(false) }
  }
  function restart() { challenge = ''; code.set(''); step.set('credentials'); error.set('') }
  return { email, password, name, remember, code, step, pending, error, honeypot, submit, restart }
}
