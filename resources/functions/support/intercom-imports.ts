import { derived, state } from '@stacksjs/stx'
import { downloadCsv, encodeCsv } from './csv'

const recordLabels = { compatible: 'Compatible', imported: 'Imported', skipped: 'Skipped', needs_review: 'Needs review' }
const runLabels = { uploading: 'Uploading', ready: 'Queued', running: 'Running', paused: 'Paused', completed: 'Completed', needs_review: 'Needs review' }
const pageSize = 25
const sourceIdPattern = /^[a-zA-Z0-9_.:-]{1,200}$/
type RecordStatus = keyof typeof recordLabels
type RunStatus = keyof typeof runLabels
type Operation = 'preview' | 'upload' | 'status' | 'pause' | 'resume'
interface ImportRecord { position: number, entityType: string, sourceId: string | null, status: RecordStatus, errorCode: string | null }
interface Preview { totalRecords: number, compatibleRecords: number, skippedRecords: number, reviewRecords: number, records: ImportRecord[] }
interface Run { id: string, status: RunStatus, totalRecords: number, processed: number, imported: number, skipped: number, failed: number, sourceHash: string, lastError: string }
interface RunDetail { run: Run, records: ImportRecord[], sourceArchiveRetained: boolean }
type MigrationRequest = (path: string, options?: RequestInit) => Promise<unknown>
type ReportRequest = (suffix: string, options?: RequestInit) => Promise<unknown>

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function isPreview(value: unknown): value is Preview {
  const result = object(value) as Partial<Preview> & { dryRun?: unknown }
  if (result.dryRun !== true || !Array.isArray(result.records) || result.totalRecords !== result.records.length) return false
  const counts = { compatible: 0, skipped: 0, needs_review: 0 }
  for (const [position, row] of result.records.entries()) {
    if (!row || row.position !== position || typeof row.entityType !== 'string' || !Object.hasOwn(counts, row.status)
      || (row.sourceId !== null && (typeof row.sourceId !== 'string' || !sourceIdPattern.test(row.sourceId)))
      || (row.errorCode !== null && typeof row.errorCode !== 'string')) return false
    counts[row.status as keyof typeof counts]++
  }
  return counts.compatible === result.compatibleRecords && counts.skipped === result.skippedRecords && counts.needs_review === result.reviewRecords
}

function isRun(value: unknown): value is Run {
  const run = object(value)
  return typeof run.id === 'string' && /^[1-9]\d*$/.test(run.id)
    && typeof run.status === 'string' && Object.hasOwn(runLabels, run.status)
    && typeof run.lastError === 'string' && typeof run.sourceHash === 'string' && /^[a-f0-9]{64}$/.test(run.sourceHash)
    && [run.totalRecords, run.processed, run.imported, run.skipped, run.failed].every(value => Number.isSafeInteger(value) && Number(value) >= 0)
}

function parseDetail(value: unknown, id: string): RunDetail {
  const { run, records, sourceArchiveRetained } = object(value)
  if (!isRun(run) || run.id !== id || !Array.isArray(records) || typeof sourceArchiveRetained !== 'boolean')
    throw new Error('The migration run response was incomplete. Try again.')
  const inventory: ImportRecord[] = []
  for (const value of records) {
    const row = object(value)
    const position = Number(row.position)
    if (!(typeof row.position === 'number' || typeof row.position === 'string') || !Number.isSafeInteger(position) || position < 0
      || position >= run.totalRecords || (inventory.at(-1)?.position ?? -1) >= position
      || typeof row.entity_type !== 'string' || typeof row.status !== 'string' || !Object.hasOwn(recordLabels, row.status)
      || row.status === 'compatible' || typeof row.error_code !== 'string')
      throw new Error('The migration record inventory was incomplete. Try again.')
    inventory.push({
      position, entityType: row.entity_type, status: row.status as RecordStatus, errorCode: row.error_code || null,
      sourceId: typeof row.external_id === 'string' && sourceIdPattern.test(row.external_id) ? row.external_id : null,
    })
  }
  return { run, records: inventory, sourceArchiveRetained }
}

export function createIntercomImports(project: () => string, canAdmin: () => boolean, request: MigrationRequest) {
  const file = state<File | null>(null)
  const preview = state<Preview | null>(null)
  const runs = state<Run[]>([])
  const selectedRunId = state('')
  const detail = state<RunDetail | null>(null)
  const busy = state<Operation | null>(null)
  const historyBusy = state(false)
  const historyCursor = state<string | null>(null)
  const error = state('')
  const historyError = state('')
  const reviewOnly = state(false)
  const page = state(0)
  const allRecords = derived(() => preview()?.records ?? detail()?.records ?? [])
  const matches = derived(() => allRecords().filter(row => !reviewOnly() || row.status === 'needs_review'))
  const pageCount = derived(() => Math.ceil(matches().length / pageSize))
  const records = derived(() => matches().slice(page() * pageSize, (page() + 1) * pageSize))
  const selectedRun = derived(() => detail()?.run ?? runs().find(run => run.id === selectedRunId()))
  const canPause = derived(() => ['ready', 'running'].includes(selectedRun()?.status ?? ''))
  const canResume = derived(() => !!detail()?.sourceArchiveRetained && ['paused', 'needs_review'].includes(selectedRun()?.status ?? ''))
  let fileInput: HTMLInputElement | undefined
  let active: AbortController | undefined
  let history: AbortController | undefined

  function clearFile() {
    if (fileInput) fileInput.value = ''
    fileInput = undefined
    file.set(null)
  }

  function clearReport() {
    preview.set(null)
    detail.set(null)
    reviewOnly.set(false)
    page.set(0)
  }

  function reset() {
    active?.abort()
    history?.abort()
    active = undefined
    history = undefined
    busy.set(null)
    historyBusy.set(false)
    clearFile()
    clearReport()
    selectedRunId.set('')
    runs.set([])
    historyCursor.set(null)
    error.set('')
    historyError.set('')
  }

  function prefix(projectId: string) { return '/api/support/projects/' + encodeURIComponent(projectId) + '/imports' }
  function mergeRuns(known: Run[], incoming: Run[]) {
    const byId = new Map(known.map(run => [run.id, run]))
    for (const run of incoming) byId.set(run.id, run)
    return [...byId.values()].sort((a, b) => b.id.length - a.id.length || b.id.localeCompare(a.id))
  }

  function remember(run: Run) {
    history?.abort()
    history = undefined
    historyBusy.set(false)
    runs.update(items => mergeRuns(items, [run]))
  }

  async function loadRuns(older = false) {
    const selected = project()
    const cursor = older ? historyCursor() : null
    if (!selected || !canAdmin() || (older && (!cursor || historyBusy()))) return
    history?.abort()
    const controller = new AbortController()
    history = controller
    historyBusy.set(true)
    historyError.set('')
    const current = () => history === controller && selected === project() && canAdmin()
    try {
      const path = prefix(selected) + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')
      const { runs: next, nextCursor = null } = object(await request(path, { signal: controller.signal }))
      if (!current()) return
      if (!Array.isArray(next) || !next.every(isRun) || (nextCursor !== null && (typeof nextCursor !== 'string' || nextCursor !== next.at(-1)?.id)))
        throw new Error('The saved migration runs were incomplete. Try again.')
      const selectedItem = selectedRun()
      runs.set(mergeRuns(older ? runs() : selectedItem ? [selectedItem] : [], next))
      historyCursor.set(nextCursor)
    }
    catch (failure) { if (current()) historyError.set(failure instanceof Error ? failure.message : 'Could not load migration runs.') }
    finally {
      if (history === controller) {
        history = undefined
        historyBusy.set(false)
      }
    }
  }

  async function operate(kind: Operation, work: (read: ReportRequest, current: () => boolean) => Promise<void>) {
    const selected = project()
    if (!selected || !canAdmin() || busy()) return
    const controller = new AbortController()
    active = controller
    busy.set(kind)
    error.set('')
    const current = () => active === controller && selected === project() && canAdmin()
    try {
      await work((suffix, options) => request(prefix(selected) + suffix, { ...options, signal: controller.signal }), current)
    }
    catch (failure) { if (current()) error.set(failure instanceof Error ? failure.message : 'The migration request failed. Try again.') }
    finally {
      if (active === controller) {
        active = undefined
        busy.set(null)
      }
    }
  }

  function chooseFile(event: Event) {
    if (!canAdmin() || busy()) return
    fileInput = event.currentTarget as HTMLInputElement
    file.set(fileInput.files?.[0] ?? null)
    selectedRunId.set('')
    error.set('')
    clearReport()
  }

  function bundleForm(bundle: File, dryRun: boolean) {
    const form = new FormData()
    form.set('file', bundle)
    form.set('dryRun', String(dryRun))
    return { method: 'POST', body: form }
  }

  async function previewBundle() {
    const bundle = file()
    if (!bundle) return
    await operate('preview', async (read, current) => {
      clearReport()
      selectedRunId.set('')
      const response = await read('/intercom', bundleForm(bundle, true))
      if (!current()) return
      if (!isPreview(response)) throw new Error('The migration preview response was incomplete. Try again.')
      preview.set(response)
      reviewOnly.set(response.reviewRecords > 0)
    })
  }

  async function readRun(id: string, read: ReportRequest, current: () => boolean) {
    const value = await read('/' + encodeURIComponent(id))
    if (!current()) return
    const snapshot = parseDetail(value, id)
    detail.set(snapshot)
    remember(snapshot.run)
    setPage(page())
  }

  async function startImport() {
    const bundle = file()
    if (!bundle || !preview()) return
    await operate('upload', async (read, current) => {
      const { run } = object(await read('/intercom', bundleForm(bundle, false)))
      if (!current()) return
      if (!isRun(run)) throw new Error('The import response was incomplete. Check saved runs before retrying.')
      clearFile()
      clearReport()
      selectedRunId.set(run.id)
      remember(run)
      await readRun(run.id, read, current)
    })
  }

  async function openRun(id = selectedRunId()) {
    if (!runs().some(run => run.id === id)) return
    await operate('status', async (read, current) => {
      if (selectedRunId() !== id || preview()) clearReport()
      else detail.set(null)
      selectedRunId.set(id)
      await readRun(id, read, current)
    })
  }

  async function controlRun(action: 'pause' | 'resume') {
    const run = selectedRun()
    if (!run || (action === 'pause' ? !canPause() : !canResume())) return
    await operate(action, async (read, current) => {
      detail.set(null)
      const response = object(await read('/' + encodeURIComponent(run.id) + '/' + action, { method: 'POST', body: '{}' }))
      if (!current()) return
      if (!isRun(response.run) || response.run.id !== run.id) throw new Error('The run update was incomplete. Refresh its status.')
      remember(response.run)
      await readRun(run.id, read, current)
    })
  }

  function setPage(index: number) {
    if (Number.isSafeInteger(index)) page.set(Math.max(0, Math.min(pageCount() - 1, index)))
  }

  function jumpToPage(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    setPage(input.valueAsNumber - 1)
    input.value = String(page() + 1)
  }

  function filterRecords(only: boolean) {
    page.set(0)
    reviewOnly.set(only)
  }

  function download() {
    const completedPreview = preview(), completedRun = detail(), projectId = project()
    if (!canAdmin() || busy() || (!completedPreview && !completedRun)) return
    const run = completedPreview ? undefined : completedRun?.run
    const inventory = completedPreview?.records ?? completedRun?.records ?? []
    const rows = inventory.map(row => [projectId, run?.id ?? null, run?.sourceHash ?? null, run ? 'import' : 'preview',
      row.position, row.entityType, row.sourceId, row.status, row.errorCode])
    const name = projectId.replace(/[^a-z0-9_-]/gi, '_') + (run ? '-run-' + run.id : '-preview')
    downloadCsv('hq-support-intercom-' + name + '.csv', encodeCsv([
      ['project_id', 'run_id', 'archive_sha256', 'stage', 'position', 'entity_type', 'source_id', 'status', 'review_code'],
      ...rows,
    ]))
  }

  return { file, preview, runs, selectedRunId, selectedRun, detail, busy, historyBusy, historyCursor, error, historyError, reviewOnly, page, pageCount, records, canPause, canResume,
    recordLabel: (status: RecordStatus) => recordLabels[status], runLabel: (status?: RunStatus) => status ? runLabels[status] : '', reset, loadRuns, chooseFile, previewBundle, startImport, openRun, controlRun,
    movePage: (delta: number) => setPage(page() + delta), jumpToPage, filterRecords, download }
}
