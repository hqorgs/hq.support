import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'bun:test'
import { escapeHtml, highlight, highlightCli, highlightHtml } from '../../resources/functions/support/highlight'
import {
  capabilityTabs,
  corePillars,
  DESKTOP_LINE_MAX,
  faqs,
  heroEmbedSnippet,
  heroScene,
  PHONE_LINE_MAX,
  setupSteps,
  typingTimeline,
} from '../../resources/functions/support/marketing-home'

const view = readFileSync(new URL('../../resources/views/index.stx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../../public/home.css', import.meta.url), 'utf8')
const data = readFileSync(new URL('../../resources/functions/support/marketing-home.ts', import.meta.url), 'utf8')
const lexers = readFileSync(new URL('../../resources/functions/support/highlight.ts', import.meta.url), 'utf8')

/** Markup a highlighter produced, with its own spans taken out: what is left must be inert text. */
function withoutSpans(html: string): string {
  return html.replace(/<span class="tok-[a-z]+">/g, '').replace(/<\/span>/g, '')
}

describe('marketing hero story', () => {
  it('keeps desktop lines within 44 characters and phone lines within 28', () => {
    expect(DESKTOP_LINE_MAX).toBe(44)
    expect(PHONE_LINE_MAX).toBe(28)
    for (const line of [...heroScene.embed, ...heroScene.inbox])
      expect(line.text.length).toBeLessThanOrEqual(DESKTOP_LINE_MAX)
    for (const line of heroScene.phone)
      expect(line.text.length).toBeLessThanOrEqual(PHONE_LINE_MAX)
    for (const line of heroEmbedSnippet.split('\n'))
      expect(line.length).toBeLessThanOrEqual(DESKTOP_LINE_MAX)
  })

  it('tells the story in order: embed, question, AI draft, resolution', () => {
    const order = ['live', 'customer', 'ai', 'draft', 'cite', 'agent', 'resolved', 'article', 'csat']
    const firstAt = (kind: string) => heroScene.inbox.find(event => event.kind === kind)!.delayMs
    const lastEmbed = heroScene.embed.at(-1)!.delayMs
    expect(firstAt('live')).toBeGreaterThan(lastEmbed)
    for (let i = 1; i < order.length; i++)
      expect(firstAt(order[i])).toBeGreaterThanOrEqual(firstAt(order[i - 1]))
    for (const lines of [heroScene.embed, heroScene.inbox, heroScene.phone]) {
      for (let i = 1; i < lines.length; i++)
        expect(lines[i].delayMs).toBeGreaterThanOrEqual(lines[i - 1].delayMs)
    }
  })

  it('moves the phone on the same clock as the desktop', () => {
    const desktopAt = (kind: string) => heroScene.inbox.find(event => event.kind === kind)!.delayMs
    const phoneAt = (kind: string) => heroScene.phone.find(event => event.kind === kind)!.delayMs
    expect(phoneAt('customer')).toBe(desktopAt('customer'))
    expect(phoneAt('typing')).toBe(desktopAt('ai'))
    expect(phoneAt('agent')).toBe(desktopAt('agent'))
    expect(phoneAt('status')).toBe(desktopAt('resolved'))
    expect(phoneAt('article')).toBe(desktopAt('article'))
    expect(phoneAt('rating')).toBe(desktopAt('csat'))
  })

  it('embeds the real messenger element', () => {
    const embed = heroScene.embed.map(line => line.text).join('\n')
    expect(embed).toContain('src="https://hq.support/support.js"')
    expect(embed).toContain('<hq-support-messenger')
    expect(embed).toContain('</hq-support-messenger>')
    expect(heroEmbedSnippet).toStartWith('<hq-support-messenger')
  })

  it('times each typed line from its own length', () => {
    expect(typingTimeline('abcd', 120)).toBe('--delay:120ms;--chars:4;--dur:280ms')
    expect(typingTimeline('x'.repeat(30), 0)).toBe('--delay:0ms;--chars:30;--dur:540ms')
    expect(typingTimeline('x'.repeat(80), 0)).toContain('--dur:900ms')
  })
})

describe('marketing bands', () => {
  it('offers the five capability tabs', () => {
    expect(capabilityTabs.map(tab => tab.label)).toEqual(['Messenger widget', 'Shared inbox', 'Help center', 'Voice and email', 'AI triage'])
    for (const tab of capabilityTabs) {
      expect(tab.icon).toStartWith('i-hugeicons-')
      expect(tab.points.length).toBeGreaterThan(0)
    }
  })

  it('walks through six setup steps, each a Buddy command', () => {
    expect(setupSteps).toHaveLength(6)
    expect(new Set(setupSteps.map(step => step.id)).size).toBe(6)
    for (const step of setupSteps) {
      expect(step.command).toStartWith('buddy ')
      expect(step.paneTitle).toBe(step.command.split(' ')[1])
      expect(step.lines.length).toBeGreaterThan(0)
    }
  })

  it('keeps every pillar and answer short enough for its card', () => {
    expect(corePillars).toHaveLength(8)
    for (const pillar of corePillars)
      expect(pillar.body.length).toBeLessThanOrEqual(60)
    expect(faqs.length).toBeGreaterThanOrEqual(4)
  })
})

describe('server highlighting', () => {
  it('never lets snippet text open a tag', () => {
    const hostile = '<img src=x onerror="alert(1)"><script>alert(1)</script>'
    for (const html of [highlightHtml(hostile), highlight(hostile), highlightCli(hostile)])
      expect(withoutSpans(html)).not.toMatch(/<[a-z/!]/i)
    expect(escapeHtml('a & <b>')).toBe('a &amp; &lt;b&gt;')
  })

  it('colours markup, code and commands', () => {
    expect(highlightHtml('<hq-support-messenger project-id="p">')).toContain('<span class="tok-tag">hq-support-messenger</span>')
    expect(highlightHtml('<a href="/x">')).toContain('<span class="tok-prop">href</span>=<span class="tok-str">"/x"</span>')
    expect(highlight('const x = await f() // done')).toBe('<span class="tok-key">const</span> x = <span class="tok-key">await</span> <span class="tok-fn">f</span>() <span class="tok-com">// done</span>')
    expect(highlightCli('buddy support:install --messenger')).toBe('<span class="tok-cmd">buddy</span> <span class="tok-fn">support:install</span> <span class="tok-flag">--messenger</span>')
    expect(highlightCli('# note\nSUPPORT_AI_PROVIDER=openai')).toBe('<span class="tok-com"># note</span>\n<span class="tok-prop">SUPPORT_AI_PROVIDER</span>=openai')
  })

  it('does not colour keywords inside strings', () => {
    expect(highlight('\'import from\'')).toBe('<span class="tok-str">\'import from\'</span>')
  })
})

describe('home page contract', () => {
  it('keeps the routes, anchors and live messenger the rest of the site relies on', () => {
    for (const needle of ['href="/app"', 'href="/help"', 'href="/register"', 'id="components"', 'id="capabilities-heading"', '@include(\'site-chat-launcher\')'])
      expect(view).toContain(needle)
    for (const name of ['connectSiteMessenger', 'preloadSiteMessenger', 'function warmChat', 'async function openChat', 'const chatOpen', 'const unread', 'const chatUnavailable', 'const connecting', 'messenger?.shutdown()'])
      expect(view).toContain(name)
  })

  it('keeps the search metadata and adds the FAQ', () => {
    expect(view).toContain('const canonicalPath = \'/\'')
    expect(view).toContain('<script type="application/ld+json">{!! schemaJson !!}</script>')
    for (const type of ['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage'])
      expect(view).toContain(`'@type': '${type}'`)
  })

  it('adds no client script beyond the existing one', () => {
    const scripts = view.match(/<script\b[^>]*>/g) ?? []
    expect(scripts).toEqual(['<script server>', '<script client>', '<script type="application/ld+json">'])
    expect(view).not.toMatch(/\bdocument\.|\bwindow\./)
  })

  it('drives the hero pause, tabs, steps and FAQ with form controls', () => {
    expect(view).toMatch(/<section ref="hero" class="home-hero"[^>]*>\s*<input type="checkbox" id="hero-pause" class="hero-pause-input">/)
    expect(view).toContain('<label for="hero-pause" class="hero-pause-btn"')
    expect(view).toContain('type="radio" name="capability"')
    expect(view).toContain('type="radio" name="setup-step"')
    expect(view).toMatch(/<details\s+class="home-faq-item" name="home-faq"/)
    expect(css).toContain('.hero-pause-input:checked ~ .hero-desktop-card .term-anim')
    expect(css).toContain('.hero-pause-input:checked ~ .hero-phone-card .term-anim')
    expect(css).toContain('animation-play-state: paused')
  })

  it('guards the header observer and only hides the header for scripted visitors', () => {
    expect(view).toContain('typeof IntersectionObserver === \'undefined\'')
    expect(view).toContain('onDestroy(() => observer.stop())')
    expect(css).toMatch(/@media \(scripting: enabled\)[\s\S]*data-home-nav='hidden'[\s\S]*:not\(:focus-within\)/)
  })

  it('draws the bento frame and typing timeline, and stills it for reduced motion', () => {
    expect(css).toContain('--pane-gap: 6px')
    expect(css).toContain('--pane-radius: 14px')
    expect(css).toContain('min-height: var(--row-h)')
    expect(css).toContain('steps(var(--chars, 20), end)')
    expect(css).toContain('clip-path: inset(0 100% 0 0)')
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/)
    expect(css).toContain('@media (prefers-color-scheme: dark)')
  })

  it('uses no em or en dashes in copy, comments or styles', () => {
    for (const source of [view, css, data, lexers])
      expect(source).not.toMatch(/[\u2013\u2014]/)
  })

  it('uses Iconify classes for every icon', () => {
    expect(view).not.toContain('<svg')
    for (const icon of [...capabilityTabs.map(tab => tab.icon), ...corePillars.map(pillar => pillar.icon)])
      expect(icon).toMatch(/^i-hugeicons-[a-z0-9-]+$/)
  })
})
