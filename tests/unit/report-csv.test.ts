import { expect, test } from 'bun:test'
import { parse } from 'csv-parse/sync'
import { projectReportDownload } from '../../resources/functions/support/report-csv'

test('report CSV preserves measurement windows, missing values and spreadsheet-safe labels', () => {
  const noData = { averageMs: null, samples: 0 }
  const zero = { averageMs: 0, samples: 1 }
  const duration = { averageMs: 120_000, samples: 2 }
  const since = Date.UTC(2026, 9, 2)
  const through = Date.UTC(2026, 10, 1)
  const { csv, filename } = projectReportDownload('project-123', {
    conversations: [{ status: '=1+1', total: '2' }, { status: 'close,"review"\nnext', total: 1 }],
    consolidations: { total: 3, active: 1 },
    messages: [],
    tickets: [],
    messengerTimings: { firstReply: zero, followUpReply: noData, resolution: duration, since, through },
    channelTimings: [{ channel: 'discord', firstReply: duration, followUpReply: noData, resolution: noData }],
    slaTimings: { firstResponse: zero, resolution: duration },
  })
  const rows = parse(csv, { columns: true }) as Record<string, string>[]
  const find = (section: string, metric: string, dimension = '') => rows.find(row => row.section === section && row.metric === metric && row.dimension === dimension)
  expect(filename).toBe('hq-support-report-project-123-2026-11-01.csv')
  expect(rows.every(row => row.project_id === 'project-123' && row.snapshot_at_utc === '2026-11-01T00:00:00.000Z')).toBe(true)
  expect(find('messenger', 'first_human_reply')).toMatchObject({ value: '0', unit: 'ms', samples: '1', window_basis: 'conversation_created_at', window_start_utc: '2026-10-02T00:00:00.000Z', window_end_utc: '2026-11-01T00:00:00.000Z' })
  expect(find('messenger', 'follow_up_reply')).toMatchObject({ value: '', samples: '0' })
  expect(find('channel', 'first_human_reply', 'discord')).toMatchObject({ value: '120000', samples: '2' })
  expect(find('ticket_sla', 'first_response')).toMatchObject({ value: '0', samples: '1', window_basis: 'first_response_at' })
  expect(find('all_time', 'conversations', 'all')).toMatchObject({ value: '3', unit: 'count', samples: '', window_start_utc: '', window_end_utc: '' })
  expect(find('all_time', 'conversations', "'=1+1")).toMatchObject({ value: '2' })
  expect(find('all_time', 'conversations', 'close,"review"\nnext')).toMatchObject({ value: '1' })
  expect(find('all_time', 'messages', 'all')).toMatchObject({ value: '0' })
  expect(find('all_time', 'consolidations', 'active')).toMatchObject({ value: '1' })
})
