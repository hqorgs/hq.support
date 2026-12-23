/** POST to a native auth Action with this page's CSRF token, fetching a fresh one once if it was refused. */
export function createSecurePost(fallback: string) {
  let csrf = ''
  return async function post(path: string, body: Record<string, unknown>, retried = false): Promise<Record<string, any>> {
    if (!csrf) {
      const response = await fetch('/api/csrf-token', { credentials: 'same-origin', cache: 'no-store' })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.token) throw new Error('Could not start a secure session. Refresh and try again.')
      csrf = result.token
    }
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(body) })
    const data = await response.json().catch(() => ({}))
    if ((response.status === 403 || response.status === 419) && !retried) {
      csrf = ''
      return post(path, body, true)
    }
    if (!response.ok) {
      if (response.status === 403 || response.status === 419) csrf = ''
      const validation = data.errors && Object.values(data.errors).flat().join(' ')
      throw new Error(data.message || validation || fallback, { cause: response.status })
    }
    return data
  }
}
