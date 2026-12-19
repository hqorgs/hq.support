import { connectPath, withConnectReturn } from '@stacksjs/hq/connect-return'
import { state } from '@stacksjs/stx'

export type ConnectStatus = 'loading' | 'invalid' | 'unauthenticated' | 'unavailable' | 'ready' | 'approved'

export interface ConnectWorkspace {
  id: number
  name: string
  role: string
}

export interface ConnectProject {
  id: string
  name: string
}

export function createSupportConnect(code: string) {
  const status = state<ConnectStatus>('loading')
  const appName = state('')
  const userEmail = state('')
  const workspaces = state<ConnectWorkspace[]>([])
  const workspaceId = state('')
  const bundle = state(false)
  const bundleMessage = state('')
  const confirmCode = state('')
  const pending = state(false)
  const error = state('')
  const connected = state<ConnectProject | null>(null)
  const signInHref = withConnectReturn('/login', code)
  const registerHref = withConnectReturn('/register', code)
  let csrf = ''
  let disposed = false

  async function csrfToken(force = false): Promise<string> {
    if (csrf && !force) return csrf
    const response = await fetch('/api/csrf-token', { credentials: 'same-origin', cache: 'no-store' })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.token) throw new Error('Could not start a secure session. Refresh and try again.')
    csrf = String(data.token)
    return csrf
  }

  async function load() {
    error.set('')
    if (!connectPath(code)) {
      status.set('invalid')
      return
    }
    status.set('loading')
    try {
      const response = await fetch(`/api/support/connect/${encodeURIComponent(code)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })
      if (disposed) return
      if (response.status === 401) {
        status.set('unauthenticated')
        return
      }
      if (!response.ok) {
        status.set('unavailable')
        return
      }
      const data = await response.json().catch(() => ({}))
      if (disposed) return
      if (!data.connection || typeof data.connection.app !== 'string') {
        status.set('unavailable')
        return
      }
      appName.set(data.connection.app)
      const meResponse = await fetch('/api/support/me', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })
      if (disposed) return
      if (meResponse.ok) {
        const me = await meResponse.json().catch(() => ({}))
        if (disposed) return
        if (me.user?.email) userEmail.set(String(me.user.email))
        const manageable = Array.isArray(me.workspaces)
          ? me.workspaces.filter((item: ConnectWorkspace) => ['owner', 'admin'].includes(String(item.role || '')))
          : []
        workspaces.set(manageable)
        if (manageable.length > 0) workspaceId.set(String(manageable[0].id))
      }
      status.set('ready')
    }
    catch {
      if (!disposed) {
        error.set('Could not reach HQ.support. Refresh and try again.')
        status.set('unavailable')
      }
    }
  }

  async function postApprove(typed: string, retried = false): Promise<Response> {
    const token = await csrfToken(retried)
    const selectedWorkspace = workspaceId().trim()
    const payload: Record<string, unknown> = { confirmCode: typed }
    if (bundle()) payload.bundle = true
    if (selectedWorkspace) payload.workspaceId = Number(selectedWorkspace)
    const response = await fetch(`/api/support/connect/${encodeURIComponent(code)}/approve`, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-CSRF-Token': token,
      },
      body: JSON.stringify(payload),
    })
    if ((response.status === 403 || response.status === 419) && !retried) {
      csrf = ''
      return postApprove(typed, true)
    }
    return response
  }

  async function approve(): Promise<'ok' | 'unauthenticated' | 'error'> {
    if (pending()) return 'error'
    const typed = confirmCode().trim()
    if (!typed) {
      error.set('Enter the confirmation code printed by Buddy.')
      return 'error'
    }
    pending.set(true)
    error.set('')
    try {
      const response = await postApprove(typed)
      if (disposed) return 'error'
      if (response.status === 401) {
        status.set('unauthenticated')
        return 'unauthenticated'
      }
      const data = await response.json().catch(() => ({}))
      if (disposed) return 'error'
      if (!response.ok || data.ok === false) {
        error.set(data.error?.message || data.message || 'Could not approve the connection.')
        return 'error'
      }
      if (bundle())
        bundleMessage.set(data.bundleSent ? 'Check your inbox for a 15-minute confirmation link.' : 'Could not send the bundle link. Run Buddy again to retry.')
      connected.set(data.project || { id: '', name: appName() || 'Your app' })
      confirmCode.set('')
      status.set('approved')
      return 'ok'
    }
    catch (failure) {
      if (!disposed) error.set(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.')
      return 'error'
    }
    finally {
      if (!disposed) pending.set(false)
    }
  }

  function destroy() {
    disposed = true
  }

  return {
    status,
    appName,
    userEmail,
    workspaces,
    workspaceId,
    bundle,
    bundleMessage,
    confirmCode,
    pending,
    error,
    connected,
    signInHref,
    registerHref,
    load,
    approve,
    destroy,
  }
}
