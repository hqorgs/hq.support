import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { dirname, join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { parse } from 'csv-parse'
import { fail, SupportError } from './errors'
import { normalizeSesInvoice } from './ses-cost-preview'
import { object } from './service'

const requiredColumns = [
  'identity_line_item_id', 'bill_invoice_id', 'bill_billing_period_start_date', 'bill_billing_period_end_date',
  'line_item_usage_account_id', 'product_region_code', 'line_item_product_code', 'line_item_operation',
  'line_item_usage_type', 'line_item_line_item_type', 'line_item_currency_code', 'line_item_usage_amount',
  'line_item_unblended_cost',
] as const
type CurRow = Record<(typeof requiredColumns)[number], string> & { line_item_net_unblended_cost?: string }
type Invoice = ReturnType<typeof normalizeSesInvoice>

// Published SES price list usage families for pay-as-you-go and the three plans.
const outbound = /^(?:[A-Z0-9]+-)?(?:Recipients(?:-EC2)?|(?:Essentials|Pro|Enterprise)-Outbound-Email)$/
const precision = 24
const scale = 10n ** BigInt(precision)
const microsScale = scale / 1_000_000n

function invalid(message: string): never {
  return fail(422, 'ses_invoice_source_invalid', message)
}

function decimal(value: string) {
  const match = /^(-?)(\d{1,24})(?:\.(\d{1,24}))?(?:[eE]([+-]?\d{1,2}))?$/.exec(value)
  if (!match) invalid('AWS CUR usage and cost must be finite non-negative decimals.')
  const [, sign, whole, fraction = '', exponent = '0'] = match
  const digits = BigInt(whole + fraction)
  if (sign && digits) invalid('AWS CUR usage and cost must be finite non-negative decimals.')
  const places = precision + Number(exponent) - fraction.length
  if (places >= 0) return digits * 10n ** BigInt(places)
  const divisor = 10n ** BigInt(-places)
  if (digits % divisor) invalid('AWS CUR usage or cost exceeds the supported decimal precision.')
  return digits / divisor
}

function readManifest(input: unknown, period: string) {
  const { executionId, exportArn, columns, dataFiles, additionalInfo } = object(input)
  const { rowCount } = object(additionalInfo)
  if (typeof executionId !== 'string' || !executionId
    || typeof exportArn !== 'string' || !/^arn:aws[-a-z0-9]*:bcm-data-exports:[-a-z0-9]+:\d{12}:[-a-zA-Z0-9/:_]+$/.test(exportArn)
    || typeof rowCount !== 'number' || !Number.isSafeInteger(rowCount) || rowCount < 0
    || !Array.isArray(columns) || !Array.isArray(dataFiles) || !dataFiles.length)
    invalid('Use an original AWS Data Exports manifest with its schema, chunks and row count.')

  const names = columns.map(column => object(column).name)
  if (names.some(name => typeof name !== 'string' || !name) || new Set(names).size !== names.length
    || requiredColumns.some(name => !names.includes(name)))
    invalid('The AWS CUR export schema is missing required billing columns or contains duplicate columns.')

  const chunks = dataFiles.map((uri: unknown) => {
    const match = typeof uri === 'string' && /^s3:\/\/[^/]+\/(?:.+\/)?([\w-]+)\/data\/(BILLING_PERIOD=\d{4}-\d{2})(?:\/([^/]+))?\/(\1-(\d{5})\.csv\.gz)$/.exec(uri)
    if (!match || match[2] !== 'BILLING_PERIOD=' + period || (match[3] && !match[3].endsWith('-' + executionId)))
      invalid('Every AWS CUR chunk must be an original gzip CSV from the reviewed billing partition.')
    return { uri: match[0], name: match[4]!, part: Number(match[5]) }
  })
  const parts = new Set(chunks.map(chunk => chunk.part))
  if (chunks.some((_, index) => !parts.has(index + 1)) || new Set(chunks.map(chunk => dirname(chunk.uri))).size !== 1)
    invalid('The AWS CUR manifest must name consecutive chunks from one export delivery.')

  return { names, chunks, rowCount }
}

function billingDate(value: string, day: string) {
  return value.startsWith(day) && /^[T ]00:00:00(?:\.0+)?(?:Z|\+00:00)?$/.test(value.slice(day.length))
}

function isPoolUsage(row: CurRow, invoice: Invoice) {
  if (row.line_item_product_code !== 'AmazonSES' || row.line_item_usage_account_id !== invoice.accountId
    || row.line_item_line_item_type !== 'Usage' || row.line_item_operation !== 'Send' || !outbound.test(row.line_item_usage_type))
    return false
  if (!row.product_region_code) invalid('AWS SES outbound usage has no Region for the reviewed account.')
  return row.product_region_code === invoice.region
}

/** Recompute the reviewed pool from the retained original manifest and every listed gzip CSV in the same directory. */
export async function readSesCostReview(reviewPath: string, manifestPath: string, now = Date.now()) {
  const invoice = normalizeSesInvoice(await Bun.file(reviewPath).json(), now)
  const manifestBytes = Buffer.from(await Bun.file(manifestPath).arrayBuffer())
  if (createHash('sha256').update(manifestBytes).digest('hex') !== invoice.manifestSha256)
    invalid('The original AWS CUR manifest digest differs from the reviewed invoice.')
  const { names, chunks, rowCount } = readManifest(JSON.parse(manifestBytes.toString('utf8')), invoice.period)
  const start = invoice.period + '-01'
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 1)
  const endDay = end.toISOString().slice(0, 10)
  const selected = new Set<string>()
  const source = createHash('sha256').update(invoice.manifestSha256)
  let rowsRead = 0
  let units = 0n
  let cost = 0n

  for (const { uri, name } of chunks) {
    const hash = createHash('sha256')
    let sawHeader = false
    const csv = parse({
      bom: true,
      max_record_size: 1024 * 1024,
      columns(header: string[]) {
        if (header.length !== names.length || header.some((name, index) => name !== names[index]))
          invalid('An AWS CUR chunk header differs from the manifest schema.')
        sawHeader = true
        return header
      },
    })
    const hashBytes = new Transform({
      transform(chunk, _encoding, callback) {
        hash.update(chunk)
        callback(null, chunk)
      },
    })
    try {
      await pipeline(createReadStream(join(dirname(manifestPath), name)), hashBytes, createGunzip(), csv, async (records) => {
        for await (const row of records as AsyncIterable<CurRow>) {
          if (++rowsRead > rowCount) invalid('AWS CUR chunk row count exceeds the manifest.')
          if (!isPoolUsage(row, invoice)) continue
          if (row.bill_invoice_id !== invoice.invoiceId || row.line_item_currency_code !== 'USD'
            || !billingDate(row.bill_billing_period_start_date, start) || !billingDate(row.bill_billing_period_end_date, endDay))
            invalid('AWS SES outbound usage must belong to the reviewed finalized invoice, USD currency and billing month.')
          const id = row.identity_line_item_id
          if (!id || selected.has(id)) invalid('AWS SES outbound usage contains a duplicate or missing line item ID.')
          selected.add(id)
          units += decimal(row.line_item_usage_amount)
          cost += decimal(row.line_item_net_unblended_cost || row.line_item_unblended_cost)
        }
      })
    }
    catch (error) {
      if (error instanceof SupportError) throw error
      invalid('An AWS CUR chunk could not be read as gzip CSV from beside the manifest.')
    }
    if (!sawHeader) invalid('An AWS CUR chunk is missing its manifest schema header.')
    source.update(JSON.stringify([uri, hash.digest('hex')]))
  }

  if (rowsRead !== rowCount) invalid('AWS CUR chunk row count differs from the manifest.')
  if (!selected.size) invalid('The export has no reviewed finalized invoice rows for this SES pool.')
  const costMicros = (cost + microsScale / 2n) / microsScale
  if (units !== BigInt(invoice.recipientUnits) * scale || costMicros !== BigInt(invoice.costMicros))
    invalid('The reviewed SES pool totals differ from the original AWS CUR export.')
  return { ...invoice, sourceSha256: source.digest('hex') }
}
