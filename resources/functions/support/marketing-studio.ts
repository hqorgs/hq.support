export type InstallTab = 'stacks' | 'web' | 'npm' | 'themed'
export type DemoTheme = 'light' | 'dark'
export type DemoAccent = 'emerald' | 'ocean' | 'indigo' | 'amber' | 'slate'
export type DemoVariant = 'pill' | 'fab' | 'compact'
export type DemoLocale = 'en' | 'de' | 'ar'
export type DemoRadius = '10px' | '20px' | '26px'
export type DemoCodeTab = 'html' | 'js'

export interface StudioLocaleCopy {
  heading: string
  subtitle: string
  agentReply: string
  customerReply: string
  placeholder: string
  sendLabel: string
  launcherLabel: string
}

export const STUDIO_ACCENT_HEX: Record<DemoAccent, string> = {
  emerald: '#0f685b',
  ocean: '#0e5a86',
  indigo: '#4338ca',
  amber: '#9a4708',
  slate: '#334155',
}

export const STUDIO_LOCALE_COPY: Record<DemoLocale, StudioLocaleCopy> = {
  en: {
    heading: 'How can we help?',
    subtitle: 'Send a message to the team.',
    agentReply: 'Hey there! Ask us anything about your workspace, sessions, or self-hosting.',
    customerReply: 'Can we switch theme and locale at runtime without dropping drafts?',
    placeholder: 'Write your message...',
    sendLabel: 'Send message',
    launcherLabel: 'Contact support',
  },
  de: {
    heading: 'Wie können wir helfen?',
    subtitle: 'Senden Sie eine Nachricht an das Team.',
    agentReply: 'Hallo! Fragen Sie uns jederzeit zu Ihrem Workspace oder API-Schlüsseln.',
    customerReply: 'Kann ich das Theme dynamisch zur Laufzeit umschalten?',
    placeholder: 'Schreiben Sie Ihre Nachricht...',
    sendLabel: 'Senden',
    launcherLabel: 'Support kontaktieren',
  },
  ar: {
    heading: 'كيف يمكننا مساعدتك؟',
    subtitle: 'أرسل رسالة إلى فريق الدعم.',
    agentReply: 'مرحباً! اسألنا في أي وقت عن مساحة العمل أو إعدادات الجلسة.',
    customerReply: 'هل يمكنني تغيير السمة واللغة مباشرة أثناء التشغيل؟',
    placeholder: 'اكتب رسالتك هنا...',
    sendLabel: 'إرسال',
    launcherLabel: 'تواصل مع الدعم',
  },
}

export function formatInstallSnippet(tab: InstallTab): string {
  if (tab === 'stacks') {
    return [
      'buddy support:install --messenger',
      'buddy support:doctor',
    ].join('\n')
  }
  if (tab === 'web') {
    return [
      '<script type="module" src="https://hq.support/support.js"></script>',
      '<hq-support-messenger project-id="YOUR_PROJECT_ID"></hq-support-messenger>',
    ].join('\n')
  }
  if (tab === 'npm') {
    return [
      'bun add @stacksjs/support-elements',
      '',
      'import "@stacksjs/support-elements/hq-support-messenger.js"',
    ].join('\n')
  }
  return [
    'import support from "https://hq.support/support.js"',
    '',
    'await support.boot({',
    '  project: "YOUR_PROJECT_ID",',
    '  sessionToken: serverSignedToken,',
    '  theme: "auto",',
    '  appearance: { accent: "#0f685b", radius: "20px" },',
    '  launcher: { variant: "pill", pulse: true },',
    '})',
  ].join('\n')
}

export function formatStudioSnippet(options: {
  tab: DemoCodeTab
  accent: string
  theme: DemoTheme
  variant: DemoVariant
  locale: DemoLocale
  radius: DemoRadius
  heading: string
}): string {
  if (options.tab === 'html') {
    return [
      '<hq-support-launcher',
      `  variant="${options.variant}"`,
      `  theme="${options.theme}"`,
      `  accent="${options.accent}"`,
      '  pulse',
      '></hq-support-launcher>',
      '',
      '<hq-support-messenger',
      '  project-id="YOUR_PROJECT_ID"',
      `  theme="${options.theme}"`,
      '  brand-name="Northstar Support"',
      `  heading="${options.heading}"`,
      '  submit-on-enter',
      `  style="--hq-support-accent:${options.accent}; --hq-support-radius:${options.radius}"`,
      '></hq-support-messenger>',
    ].join('\n')
  }
  return [
    'import support from "https://hq.support/support.js"',
    '',
    'await support.boot({',
    '  project: "YOUR_PROJECT_ID",',
    '  sessionToken: serverIssuedToken,',
    `  locale: "${options.locale}",`,
    `  theme: "${options.theme}",`,
    '  position: "bottom-right",',
    '  appearance: {',
    `    accent: "${options.accent}",`,
    `    radius: "${options.radius}",`,
    '  },',
    '  launcher: {',
    `    variant: "${options.variant}",`,
    '    pulse: true,',
    '  },',
    '  behavior: {',
    '    submitOnEnter: true,',
    '    quickReplies: ["Billing question", "SSO setup"],',
    '  },',
    '})',
  ].join('\n')
}
