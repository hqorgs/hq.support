import type { ChannelReportTimings, ReportDuration, ReportTimings, SlaReportTimings } from '../../../app/Support/reports'

export type Aggregate = { status?: string, author_type?: string, total: number | string }
export interface ProjectReport {
  conversations: Aggregate[]
  consolidations?: { total: number, active: number }
  messages: Aggregate[]
  tickets: Aggregate[]
  messengerTimings: ReportTimings & { since: number, through: number }
  channelTimings?: ChannelReportTimings[]
  slaTimings?: SlaReportTimings
}

type Cell = string | number | null

export function totalCount(rows: Aggregate[]) {
  return rows.reduce((sum, row) => sum + Number(row.total), 0)
}

function csvCell(value: Cell) {
  if (value === null) return ''
  const text = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@-])/.test(value) ? "'" + value : String(value)
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}

export function projectReportDownload(projectId: string, report: ProjectReport) {
  const since = new Date(report.messengerTimings.since).toISOString()
  const through = new Date(report.messengerTimings.through).toISOString()
  const rows: Cell[][] = [[
    'project_id', 'snapshot_at_utc', 'section', 'metric', 'dimension', 'value', 'unit', 'samples', 'window_basis', 'window_start_utc', 'window_end_utc',
  ]]
  function duration(section: string, metric: string, dimension: string, value: ReportDuration, windowBasis: string) {
    rows.push([projectId, through, section, metric, dimension, value.averageMs, 'ms', value.samples, windowBasis, since, through])
  }
  function responseTimings(section: string, dimension: string, timings: ReportTimings) {
    duration(section, 'first_human_reply', dimension, timings.firstReply, 'conversation_created_at')
    duration(section, 'follow_up_reply', dimension, timings.followUpReply, 'conversation_created_at')
    duration(section, 'resolution', dimension, timings.resolution, 'conversation_created_at')
  }
  function count(metric: string, dimension: string, value: number) {
    rows.push([projectId, through, 'all_time', metric, dimension, value, 'count', null, null, null, null])
  }
  function totals(metric: string, group: Aggregate[], key: 'status' | 'author_type') {
    count(metric, 'all', totalCount(group))
    for (const row of group.toSorted((a, b) => (a[key] || '').localeCompare(b[key] || '')))
      count(metric, row[key] || '', Number(row.total))
  }

  responseTimings('messenger', '', report.messengerTimings)
  for (const row of report.channelTimings ?? []) responseTimings('channel', row.channel, row)
  if (report.slaTimings) {
    duration('ticket_sla', 'first_response', '', report.slaTimings.firstResponse, 'first_response_at')
    duration('ticket_sla', 'resolution', '', report.slaTimings.resolution, 'resolved_at')
  }
  totals('conversations', report.conversations, 'status')
  totals('messages', report.messages, 'author_type')
  totals('tickets', report.tickets, 'status')
  if (report.consolidations) {
    count('consolidations', 'all', report.consolidations.total)
    count('consolidations', 'active', report.consolidations.active)
  }

  const filename = 'hq-support-report-' + projectId.replace(/[^a-z0-9_-]/gi, '_') + '-' + through.slice(0, 10) + '.csv'
  return { filename, csv: rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n' }
}
