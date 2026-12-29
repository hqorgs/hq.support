import type { CodeLanguage } from './highlight'

/**
 * Everything the marketing home page shows, as plain data.
 *
 * The hero tells one support story across two panes that share a clock: the
 * desktop window embeds the messenger, a question arrives, AI drafts an answer
 * from the help center, and an agent resolves the ticket, while the phone
 * shows the same conversation from the customer's side. Each line carries the
 * millisecond it appears at, so both panes stay in step without JavaScript.
 *
 * Line budget: desktop lines stay within 44 characters and phone lines within
 * 28, so nothing clips at 1440px desktop or 390px mobile.
 */

export const DESKTOP_LINE_MAX = 44
export const PHONE_LINE_MAX = 28

export interface TimedLine {
  delayMs: number
  text: string
}

export interface EmbedLine extends TimedLine {}

export type InboxEventKind = 'customer' | 'ai' | 'draft' | 'cite' | 'agent' | 'resolved' | 'article' | 'csat' | 'live'

export interface InboxEvent extends TimedLine {
  kind: InboxEventKind
  label?: string
}

export type PhoneEventKind = 'customer' | 'typing' | 'agent' | 'article' | 'status' | 'rating'

export interface PhoneEvent extends TimedLine {
  kind: PhoneEventKind
  label?: string
}

export const heroScene = {
  workspace: 'Northwind Support',
  site: 'northwind.app',
  ticket: '#1042',
  /** The embed, typed into the site's layout. */
  embed: [
    { delayMs: 0, text: '<script type="module"' },
    { delayMs: 180, text: '  src="https://hq.support/support.js">' },
    { delayMs: 420, text: '</script>' },
    { delayMs: 560, text: '<hq-support-messenger' },
    { delayMs: 740, text: '  project-id="nw_7f3k"' },
    { delayMs: 900, text: '  theme="auto">' },
    { delayMs: 1040, text: '</hq-support-messenger>' },
  ] satisfies EmbedLine[],
  /** The shared inbox, as the agent sees ticket #1042 arrive and resolve. */
  inbox: [
    { delayMs: 1300, kind: 'live', text: 'Messenger live on northwind.app' },
    { delayMs: 1600, kind: 'customer', label: 'Ada Park', text: 'My SSO login loops back to sign-in.' },
    { delayMs: 1850, kind: 'ai', label: 'AI triage', text: 'Auth, high priority, English' },
    { delayMs: 2050, kind: 'draft', label: 'Draft from 2 help articles', text: 'Your IdP certificate expired Dec 26.' },
    { delayMs: 2200, kind: 'draft', text: 'Upload the new one in Settings > SSO.' },
    { delayMs: 2400, kind: 'cite', text: 'Reset SSO login' },
    { delayMs: 2400, kind: 'cite', text: 'Rotate SAML certificates' },
    { delayMs: 2700, kind: 'agent', label: 'Maya', text: 'Approved and sent the draft' },
    { delayMs: 2950, kind: 'resolved', text: 'Ticket #1042 resolved in 4 min' },
    { delayMs: 3150, kind: 'article', text: 'Linked to Help: Reset SSO login' },
    { delayMs: 3350, kind: 'csat', text: 'Ada rated the reply 5 of 5' },
  ] satisfies InboxEvent[],
  /** The same conversation on the customer's phone. */
  phone: [
    { delayMs: 1600, kind: 'customer', text: 'My SSO login keeps looping.' },
    { delayMs: 1850, kind: 'typing', text: 'Support is typing' },
    { delayMs: 2700, kind: 'agent', label: 'Maya', text: 'Your IdP certificate' },
    { delayMs: 2700, kind: 'agent', text: 'expired. Upload a new one' },
    { delayMs: 2700, kind: 'agent', text: 'in Settings > SSO.' },
    { delayMs: 2950, kind: 'status', text: 'Ticket #1042 resolved' },
    { delayMs: 3150, kind: 'article', label: 'Reset SSO login', text: 'Help center, 2 min read' },
    { delayMs: 3350, kind: 'rating', text: 'You rated this 5 of 5' },
  ] satisfies PhoneEvent[],
}

/** The CSS timeline a typed line needs: when it starts, how many steps, how long. */
export function typingTimeline(text: string, delayMs: number): string {
  const chars = Math.max(text.length, 1)
  const durMs = Math.min(900, Math.max(280, chars * 18))
  return `--delay:${delayMs}ms;--chars:${chars};--dur:${durMs}ms`
}

/** The CSS timeline a revealed line needs. */
export function revealTimeline(delayMs: number): string {
  return `--delay:${delayMs}ms`
}

/** The one element a site adds, shown in the pitch pane on two lines. */
export const heroEmbedSnippet = '<hq-support-messenger\n  project-id="nw_7f3k">'

export const heroPlatforms = [
  { icon: 'i-hugeicons-globe-02', label: 'Web' },
  { icon: 'i-hugeicons-apple', label: 'macOS and iOS' },
  { icon: 'i-hugeicons-android', label: 'Android' },
  { icon: 'i-hugeicons-mail-01', label: 'Email' },
  { icon: 'i-hugeicons-call', label: 'Voice' },
]

export interface CapabilityTab {
  id: string
  label: string
  icon: string
  title: string
  body: string
  points: string[]
  file: string
  language: CodeLanguage
  code: string
}

export const capabilityTabs: CapabilityTab[] = [
  {
    id: 'messenger',
    label: 'Messenger widget',
    icon: 'i-hugeicons-message-01',
    title: 'A messenger that fits any site.',
    body: 'Five standard custom elements with their own Shadow DOM. Style them with attributes, CSS custom properties or ::part().',
    points: ['Works in React, Vue, Svelte or plain HTML', 'Strict CSP with published style hashes', 'English, German and Arabic with RTL'],
    file: 'index.html',
    language: 'html',
    code: [
      '<hq-support-launcher variant="pill" pulse>',
      '</hq-support-launcher>',
      '',
      '<hq-support-messenger',
      '  project-id="nw_7f3k"',
      '  theme="auto"',
      '  style="--hq-support-accent:#0f685b">',
      '</hq-support-messenger>',
    ].join('\n'),
  },
  {
    id: 'inbox',
    label: 'Shared inbox',
    icon: 'i-hugeicons-inbox',
    title: 'One inbox for the whole team.',
    body: 'Your server signs each customer in, so every conversation lands identified, searchable and ready to route.',
    points: ['Live presence and typing indicators', 'Internal notes never reach the customer', 'Round robin and capacity routing'],
    file: 'server/support.ts',
    language: 'ts',
    code: [
      '// Mint a short-lived customer session on your server',
      'const res = await fetch(`${hq}/v1/projects/${project}/sessions`, {',
      '  method: \'POST\',',
      '  headers: { authorization: `Bearer ${ingestKey}` },',
      '  body: JSON.stringify({ externalId: user.id, email: user.email }),',
      '})',
      'const { token } = await res.json()',
    ].join('\n'),
  },
  {
    id: 'help',
    label: 'Help center',
    icon: 'i-hugeicons-book-open-01',
    title: 'Docs your customers can search.',
    body: 'Publish versioned articles from the Markdown you already keep. The messenger searches them before anyone has to ask.',
    points: ['Preview a sync before anything is sent', 'Full-text or pgvector search', 'Articles link straight into replies'],
    file: 'Terminal',
    language: 'cli',
    code: [
      '# Preview which files would be published',
      'buddy support:sync-docs docs/getting-started.md --dry-run',
      '',
      '# Publish them to your help center',
      'buddy support:sync-docs docs/getting-started.md',
    ].join('\n'),
  },
  {
    id: 'channels',
    label: 'Voice and email',
    icon: 'i-hugeicons-call',
    title: 'Email and calls in the same thread.',
    body: 'Inbound email threads into the conversation it answers, and phone calls stream through your own voice server.',
    points: ['Thread-aware inbound email', 'Twilio voice with live streams', 'Cost previews before you settle'],
    file: 'Terminal',
    language: 'cli',
    code: [
      '# Answer phone calls from the shared inbox',
      'buddy voice:serve',
      '',
      '# Check email costs before settling a month',
      'buddy support:ses-cost-preview --file ses-usage.json',
    ].join('\n'),
  },
  {
    id: 'ai',
    label: 'AI triage',
    icon: 'i-hugeicons-ai-brain-01',
    title: 'Drafts grounded in your own docs.',
    body: 'AI sorts each new conversation and drafts a reply that cites your help articles. An agent approves before it is sent.',
    points: ['Cites the exact articles it used', 'Hands off to a human at any time', 'Hard monthly spending ceilings'],
    file: '.env',
    language: 'cli',
    code: [
      '# Text answers and copilot use the native Stacks AI driver',
      'SUPPORT_AI_PROVIDER=anthropic',
      'ANTHROPIC_MODEL=claude-haiku-5-5',
    ].join('\n'),
  },
]

export type StageLineKind = 'out' | 'ok' | 'dim'

export interface SetupStep {
  id: string
  title: string
  body: string
  command: string
  paneTitle: string
  lines: { kind: StageLineKind, text: string }[]
}

export const setupSteps: SetupStep[] = [
  {
    id: 'connect',
    title: 'Connect your project',
    body: 'Approve the connection in your browser. The messenger mounts in your layout.',
    command: 'buddy support:install --messenger',
    paneTitle: 'support:install',
    lines: [
      { kind: 'dim', text: 'Waiting for approval in your browser' },
      { kind: 'ok', text: 'Project approved' },
      { kind: 'ok', text: 'Messenger mounted in your layout' },
      { kind: 'ok', text: 'Read key stored server side' },
    ],
  },
  {
    id: 'doctor',
    title: 'Check the connection',
    body: 'Confirms your configuration and read access before customers arrive.',
    command: 'buddy support:doctor',
    paneTitle: 'support:doctor',
    lines: [
      { kind: 'ok', text: 'Project configuration found' },
      { kind: 'ok', text: 'Read access works' },
      { kind: 'out', text: 'Ready for customer sessions' },
    ],
  },
  {
    id: 'verify',
    title: 'Claim the Stacks free tier',
    body: 'Prove you own the deployed domain to unlock the free allowance.',
    command: 'buddy support:verify https://northwind.app --confirm',
    paneTitle: 'support:verify',
    lines: [
      { kind: 'dim', text: 'Checking northwind.app' },
      { kind: 'ok', text: 'Domain ownership proven' },
      { kind: 'out', text: '2 agents and 100 conversations a month' },
    ],
  },
  {
    id: 'docs',
    title: 'Publish your help center',
    body: 'Sync the Markdown files you choose. Nothing is uploaded implicitly.',
    command: 'buddy support:sync-docs docs/getting-started.md',
    paneTitle: 'support:sync-docs',
    lines: [
      { kind: 'dim', text: 'Reading docs/getting-started.md' },
      { kind: 'ok', text: 'Article published' },
      { kind: 'out', text: 'Searchable from the messenger' },
    ],
  },
  {
    id: 'import',
    title: 'Bring your Intercom history',
    body: 'Capture conversations and attachments into a private archive you review first.',
    command: 'buddy support:intercom-capture --plan plan.json',
    paneTitle: 'support:intercom-capture',
    lines: [
      { kind: 'dim', text: 'Reading the selected source IDs' },
      { kind: 'ok', text: 'Conversations captured' },
      { kind: 'ok', text: 'Attachment hashes verified' },
      { kind: 'out', text: 'Archive ready for review' },
    ],
  },
  {
    id: 'work',
    title: 'Run workflows and SLA clocks',
    body: 'Schedule the durable worker beside your queues. Waits survive restarts.',
    command: 'buddy support:work --limit 50',
    paneTitle: 'support:work',
    lines: [
      { kind: 'dim', text: 'Claiming due workflow runs' },
      { kind: 'ok', text: 'SLA timers advanced' },
      { kind: 'ok', text: 'Outbox delivered' },
    ],
  },
]

export interface Pillar {
  icon: string
  title: string
  body: string
}

export const corePillars: Pillar[] = [
  { icon: 'i-hugeicons-database', title: 'Your database', body: 'Every conversation stays in your Postgres or SQLite.' },
  { icon: 'i-hugeicons-source-code', title: 'MIT core', body: 'Read, fork and self-host the whole codebase.' },
  { icon: 'i-hugeicons-lock-key', title: 'Server-signed identity', body: 'Browser widgets never hold a write key.' },
  { icon: 'i-hugeicons-shield-01', title: 'Strict CSP', body: 'No eval, no inline scripts, hashed styles.' },
  { icon: 'i-hugeicons-translate', title: 'Three languages', body: 'English, German and Arabic with full RTL.' },
  { icon: 'i-hugeicons-workflow-circle-01', title: 'Durable workflows', body: 'SLA clocks and waits survive a restart.' },
  { icon: 'i-hugeicons-wallet-01', title: 'Hard spending caps', body: 'Overage billing stays off until you allow it.' },
  { icon: 'i-hugeicons-laptop', title: 'Native apps', body: 'Answer from macOS, iOS and Android.' },
]

export interface Faq {
  question: string
  answer: string
}

export const faqs: Faq[] = [
  {
    question: 'Do the web components work with React, Vue, Svelte or plain HTML?',
    answer: 'Yes. All five components are standard custom elements with open Shadow DOM roots. They carry their own scoped CSS, expose CSS custom properties and ::part() selectors, and never leak styles into your app.',
  },
  {
    question: 'Do the widgets work with a strict Content Security Policy?',
    answer: 'Yes. The hosted build has no eval and no inline scripts, publishes SHA-256 style hashes in its manifest, accepts a style nonce, and pins immutable entrypoints.',
  },
  {
    question: 'How is customer identity kept secure in the browser?',
    answer: 'API keys stay on your server. Your backend creates a short-lived session token for one contact and project, which the messenger holds in memory and the server checks against your allowed origins.',
  },
  {
    question: 'What is the difference between the self-hosted core and hosted plans?',
    answer: 'Self-hosting gives you the full MIT core on your own database with no seat or conversation caps. Hosted workspaces handle infrastructure, backups and managed channels with monthly allowances and hard spending caps.',
  },
  {
    question: 'Can I move my history over from Intercom?',
    answer: 'Yes. The capture command copies the conversations and attachments you select into a private archive, verifies attachment hashes, and lets you review everything before it is imported.',
  },
]
