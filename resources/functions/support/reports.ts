import { derived, state } from '@stacksjs/stx'
import { createSupportConsole } from './console'
import { projectReportDownload, totalCount } from './report-csv'
import type { Aggregate, ProjectReport } from './report-csv'

const channelLabels: Record<string, string> = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp', messenger: 'Facebook Messenger', instagram: 'Instagram', slack: 'Slack', discord: 'Discord' }

export function createReports() {
  const workspace = createSupportConsole()
  const snapshot = state<{ projectId: string, value: ProjectReport } | null>(null)
  const report = derived(() => {
    const current = snapshot()
    return current?.projectId === workspace.project() ? current.value : null
  })
  async function load() {
    snapshot.set(null)
    const projectId = workspace.project()
    if (!projectId) return
    const result = await workspace.run<ProjectReport>(() => workspace.request(workspace.projectPath('/reports')))
    if (result && projectId === workspace.project()) snapshot.set({ projectId, value: result })
  }
  async function boot() { await workspace.boot(); await load() }
  function download() {
    const current = snapshot()
    if (workspace.loading() || !current || current.projectId !== workspace.project()) return
    const { filename, csv } = projectReportDownload(current.projectId, current.value)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.append(link)
    try { link.click() }
    finally {
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    }
  }
  function total(rows?: Aggregate[]) { return totalCount(rows ?? []).toLocaleString() }
  function duration(ms: number | null) {
    if (ms === null) return 'No data'
    if (ms < 1_000) return new Intl.NumberFormat(undefined, { style: 'unit', unit: 'millisecond' }).format(ms)
    const [unit, scale] = ms < 60_000 ? ['second', 1_000] as const : ms < 3_600_000 ? ['minute', 60_000] as const : ['hour', 3_600_000] as const
    return new Intl.NumberFormat(undefined, { style: 'unit', unit, maximumFractionDigits: 1 }).format(ms / scale)
  }
  function timings() {
    const value = report()?.messengerTimings
    if (!value) return []
    return [
      { label: 'First human reply', detail: 'From the first customer message to the first public reply by an agent.', ...value.firstReply },
      { label: 'Follow-up reply', detail: 'From the latest customer message to the next public reply by an agent.', ...value.followUpReply },
      { label: 'Time to resolution', detail: 'From the first customer message to the latest close of a closed conversation.', ...value.resolution },
    ]
  }
  function channels() {
    return (report()?.channelTimings || []).map(row => ({ ...row, label: channelLabels[row.channel] ?? row.channel }))
  }
  function slaTimings() {
    const value = report()?.slaTimings
    return value ? [
      { label: 'SLA first response', ...value.firstResponse },
      { label: 'SLA resolution', ...value.resolution },
    ] : []
  }
  return { workspace, report, load, boot, download, total, duration, timings, channels, slaTimings }
}
