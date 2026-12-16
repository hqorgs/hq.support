import type { SupportTeamMember } from './loader'

type SupportController = ReturnType<typeof import('./loader').createSupport>

const DEFAULT_HQ_TEAM: SupportTeamMember[] = [
  {
    name: 'Chris Breuer',
    avatar: 'https://avatars.githubusercontent.com/u/6228425?v=4&s=96',
    role: 'owner',
  },
  {
    name: 'Glenn Michael Torregosa',
    avatar: 'https://avatars.githubusercontent.com/u/29087513?v=4&s=96',
    role: 'admin',
  },
]

function formatTeamSubtitle(team: SupportTeamMember[]): string {
  const firstNames = team.map(member => member.name.split(/\s+/)[0]).filter(Boolean)
  if (firstNames.length >= 2)
    return `Chat with ${firstNames[0]} & ${firstNames[1]} from the HQ.support team.`
  if (firstNames.length === 1)
    return `Chat with ${firstNames[0]} from the HQ.support team.`
  return 'Chat with the HQ.support team.'
}

/** Load the same hosted Messenger that customers embed on their own sites. */
export async function connectSiteMessenger(pageSignal: AbortSignal, launcher: HTMLElement): Promise<SupportController> {
  const signal = AbortSignal.any([pageSignal, AbortSignal.timeout(15000)])
  const response = await fetch('/api/support/site-messenger', { cache: 'no-store', credentials: 'omit', signal })
  if (!response.ok) throw new Error('Support chat could not connect.')
  const data = await response.json() as { project: string | null, team?: SupportTeamMember[], acceptingNewConversations?: boolean }
  if (!data.project) throw new Error('Support chat is unavailable.')

  // Resume only an existing guest when new conversations are unavailable.
  // Passing the token explicitly prevents the loader from creating a fresh guest on expiry.
  let sessionToken: string | undefined
  if (data.acceptingNewConversations === false) {
    try { sessionToken = sessionStorage.getItem(`hq-support:anonymous:${location.origin}/:${data.project}`) || undefined }
    catch { /* Storage is optional. */ }
    if (!sessionToken) throw new Error('Support chat is unavailable.')
  }

  const team = Array.isArray(data.team) && data.team.length > 0 ? data.team : DEFAULT_HQ_TEAM
  const entrypoint = new URL('/support.js', location.origin).href
  const { createSupport } = await import(entrypoint) as typeof import('./loader')
  signal.throwIfAborted()
  const support = createSupport()
  const shutdown = () => support.shutdown()
  signal.addEventListener('abort', shutdown, { once: true })
  try {
    await support.boot({
      project: data.project,
      externalLauncher: launcher,
      sessionToken,
      resumeAnonymousSession: true,
      team,
      copy: {
        brandName: 'hq.support',
        heading: 'Hi there',
        subtitle: formatTeamSubtitle(team),
        welcomeTitle: 'Ask Chris & Glenn anything',
        welcomeMessage: 'Questions about self-hosting, Shadow DOM web components, or Stacks? Send a message and we will jump right in.',
        placeholder: 'Ask Chris & Glenn a question...',
      },
      behavior: {
        submitOnEnter: true,
        quickReplies: ['Self-hosting setup', 'Web components API', 'Stacks free tier'],
      },
    })
    signal.throwIfAborted()
    // Opening a launcher saves a session even if the visitor never sent a message.
    if (data.acceptingNewConversations === false && !support.getState().conversationId)
      throw new Error('Support chat is unavailable.')
    return support
  }
  catch (error) {
    shutdown()
    throw error
  }
  finally {
    signal.removeEventListener('abort', shutdown)
  }
}
