import { state } from '@stacksjs/stx'
import { createSecurePost } from './secure-post'

const UNREACHABLE = 'The server could not be reached. Please retry.'
const message = (failure: unknown) => failure instanceof Error ? failure.message : UNREACHABLE

/** Asks for a reset link. The server answers the same whether or not the account exists. */
export function createPasswordForgot() {
  const email = state(''), sent = state(false), pending = state(false), error = state('')
  const post = createSecurePost('The reset link could not be sent. Please try again.')

  async function submit() {
    if (pending()) return
    pending.set(true)
    error.set('')
    try {
      await post('/api/password/forgot', { email: email().trim() })
      sent.set(true)
    }
    catch (failure) { error.set(message(failure)) }
    finally { pending.set(false) }
  }
  return { email, sent, pending, error, submit }
}

/** The mailed link: checks it before asking for a password, so an expired one says so first. */
export function createPasswordReset(token: string, email: string) {
  const step = state<'checking' | 'unchecked' | 'invalid' | 'form' | 'done'>('checking')
  const password = state(''), pending = state(false), error = state('')
  const post = createSecurePost('The password could not be changed. Please try again.')

  async function check() {
    if (!token || !email) {
      step.set('invalid')
      return
    }
    step.set('checking')
    error.set('')
    try {
      await post('/api/password/verify-token', { token, email })
      step.set('form')
    }
    catch (failure) {
      // Only an answer about the link says it is dead; a busy or unreachable server does not.
      if (failure instanceof Error && [400, 404, 422].includes(Number(failure.cause))) step.set('invalid')
      else {
        error.set(message(failure))
        step.set('unchecked')
      }
    }
  }

  async function submit() {
    if (pending()) return
    pending.set(true)
    error.set('')
    try {
      await post('/api/password/reset', { token, email, password: password(), password_confirmation: password() })
      password.set('')
      step.set('done')
    }
    catch (failure) { error.set(message(failure)) }
    finally { pending.set(false) }
  }
  return { email, step, password, pending, error, check, submit }
}
