import type { SupportTeamMember } from './loader'

type LoaderModule = typeof import('./loader')
type SupportController = ReturnType<LoaderModule['createSupport']>
export type SiteMessenger = SupportController

interface SiteMessengerConfig {
  project: string | null
  acceptingNewConversations?: boolean
  team?: SupportTeamMember[]
  entrypoint?: string
}

interface ConnectSiteOptions {
  onOpened?: () => void
  onClosed?: () => void
  onUnread?: (count: number) => void
}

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

let loaderModulePromise: Promise<LoaderModule> | undefined
let prefetchedConfigPromise: Promise<SiteMessengerConfig> | undefined
let prefetchedAt = 0
let avatarsWarmed = false

function warmAvatars(team: SupportTeamMember[]): void {
  if (avatarsWarmed || typeof Image === 'undefined') return
  avatarsWarmed = true
  for (const member of team) {
    if (!member.avatar) continue
    const img = new Image()
    img.referrerPolicy = 'no-referrer'
    img.decoding = 'async'
    img.src = member.avatar
  }
}

function loadSupportModule(preferredEntry?: string | null): Promise<LoaderModule> {
  if (loaderModulePromise) return loaderModulePromise
  const primary = preferredEntry && preferredEntry.startsWith('/widgets/')
    ? new URL(preferredEntry, location.origin).href
    : new URL('/support.js', location.origin).href
  const fallback = new URL('/support.js', location.origin).href
  loaderModulePromise = import(primary)
    .catch(() => (primary !== fallback ? import(fallback) : Promise.reject(new Error('Support module failed to load.'))))
    .then(async (mod: LoaderModule) => {
      if (typeof mod.preloadSupportElements === 'function')
        await mod.preloadSupportElements()
      return mod
    })
    .catch((error) => {
      loaderModulePromise = undefined
      throw error
    })
  return loaderModulePromise
}

function fetchSiteConfig(signal?: AbortSignal): Promise<SiteMessengerConfig> {
  return fetch('/api/support/site-messenger', { cache: 'no-store', credentials: 'omit', signal })
    .then(async (response) => {
      if (!response.ok) throw new Error('Support chat could not connect.')
      return await response.json() as SiteMessengerConfig
    })
}

function formatTeamSubtitle(team: SupportTeamMember[]): string {
  const firstNames = team.map(member => member.name.split(/\s+/)[0]).filter(Boolean)
  if (firstNames.length >= 2)
    return `Chat with ${firstNames[0]} & ${firstNames[1]} from the HQ.support team.`
  if (firstNames.length === 1)
    return `Chat with ${firstNames[0]} from the HQ.support team.`
  return 'Chat with the HQ.support team.'
}

/**
 * Warm up immutable JS modules, custom elements, config, and team avatars on pointer/focus intent.
 * Creates zero customer sessions and never mounts DOM until the visitor clicks the launcher.
 */
export function preloadSiteMessenger(launcher?: HTMLElement): void {
  const entry = launcher?.dataset?.widgetEntry
  const bundle = launcher?.dataset?.widgetBundle
  if (bundle && bundle.startsWith('/widgets/'))
    void import(new URL(bundle, location.origin).href).catch(() => {})
  void loadSupportModule(entry).catch(() => {})
  warmAvatars(DEFAULT_HQ_TEAM)
  const fresh = prefetchedConfigPromise && (Date.now() - prefetchedAt) < 15000
  if (!fresh) {
    prefetchedAt = Date.now()
    prefetchedConfigPromise = fetchSiteConfig()
      .then((config) => {
        if (config.team?.length) warmAvatars(config.team)
        if (!config.project || !config.acceptingNewConversations) prefetchedConfigPromise = undefined
        return config
      })
      .catch(() => {
        prefetchedConfigPromise = undefined
        return { project: null }
      })
  }
}

/** Load the same hosted Messenger that customers embed on their own sites. */
export async function connectSiteMessenger(
  pageSignal: AbortSignal,
  launcher: HTMLElement,
  callbacks: ConnectSiteOptions = {},
): Promise<SupportController> {
  const signal = AbortSignal.any([pageSignal, AbortSignal.timeout(15000)])
  const entry = launcher.dataset?.widgetEntry
  const bundle = launcher.dataset?.widgetBundle
  if (bundle && bundle.startsWith('/widgets/'))
    void import(new URL(bundle, location.origin).href).catch(() => {})

  const fresh = prefetchedConfigPromise && (Date.now() - prefetchedAt) < 15000
  const configTask = fresh
    ? prefetchedConfigPromise!.then(cached => (cached.project && cached.acceptingNewConversations ? cached : fetchSiteConfig(signal)))
    : fetchSiteConfig(signal)
  const moduleTask = loadSupportModule(entry)

  const [data, loader] = await Promise.all([configTask, moduleTask])
  signal.throwIfAborted()
  if (!data.project) {
    prefetchedConfigPromise = undefined
    throw new Error('Support chat is unavailable.')
  }

  const team = Array.isArray(data.team) && data.team.length > 0 ? data.team : DEFAULT_HQ_TEAM
  warmAvatars(team)

  const support = loader.createSupport()
  if (callbacks.onOpened) support.on('opened', callbacks.onOpened)
  if (callbacks.onClosed) support.on('closed', callbacks.onClosed)
  if (callbacks.onUnread) {
    support.on('unread', event => callbacks.onUnread!(Number((event as CustomEvent).detail?.count || 0)))
  }

  const shutdown = () => support.shutdown()
  signal.addEventListener('abort', shutdown, { once: true })
  try {
    await support.boot({
      project: data.project,
      externalLauncher: launcher,
      resumeAnonymousSession: true,
      allowNewAnonymousSession: Boolean(data.acceptingNewConversations),
      openImmediately: Boolean(data.acceptingNewConversations),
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
    if (!data.acceptingNewConversations && !support.getState().conversationId)
      throw new Error('There is no conversation to resume.')
    return support
  }
  catch (error) {
    prefetchedConfigPromise = undefined
    shutdown()
    throw error
  }
  finally {
    signal.removeEventListener('abort', shutdown)
  }
}
