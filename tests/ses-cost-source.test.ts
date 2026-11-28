import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { readSesCostReview } from '../app/Support/ses-cost-source'

const columns = [
  'identity_line_item_id', 'bill_invoice_id', 'bill_billing_period_start_date', 'bill_billing_period_end_date',
  'line_item_usage_account_id', 'product_region_code', 'line_item_product_code', 'line_item_operation',
  'line_item_usage_type', 'line_item_line_item_type', 'line_item_currency_code', 'line_item_usage_amount',
  'line_item_unblended_cost', 'line_item_net_unblended_cost', 'line_item_line_item_description',
]

const row = [
  'id-1', 'invoice-1', '2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z',
  '123456789012', 'us-east-1', 'AmazonSES', 'Send', 'USE1-Recipients', 'Usage', 'USD', '1',
  '4.949E-5', '', '"text, with a comma and ""quotes"""',
]

test('verifies a finalized SES pool against every AWS CUR chunk and binds the reviewed bytes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'support-cur-'))
  const manifestPath = join(root, 'Manifest.json')
  const reviewPath = join(root, 'review.json')
  const part = join(root, 'billing-00002.csv.gz')
  const modify = (fields: Record<string, string>) => row.map((value, index) => fields[columns[index]!] ?? value)
  const free = modify({ identity_line_item_id: 'id-2', line_item_usage_type: 'USE1-Recipients-EC2', line_item_net_unblended_cost: '0' })
  const paid = modify({ identity_line_item_id: 'id-3', line_item_usage_type: 'USE1-Essentials-Outbound-Email', line_item_unblended_cost: '0.00005001' })
  const extras = [
    modify({ identity_line_item_id: 'attachment', line_item_usage_type: 'USE1-Attachments' }),
    modify({ identity_line_item_id: 'refund', line_item_line_item_type: 'Refund' }),
    modify({ identity_line_item_id: 'other-region', product_region_code: 'us-west-2' }),
  ]
  const writeChunk = (path: string, data: string[][], header = columns) => Bun.write(path, gzipSync([header, ...data].map(record => record.join(',')).join('\r\n') + '\r\n'))
  const manifest = {
    exportArn: 'arn:aws:bcm-data-exports:us-east-1:123456789012:export/billing-fixture',
    executionId: 'fixture-execution',
    columns: columns.map(name => ({ name, type: 'string' })),
    dataFiles: ['00001', '00002'].map(suffix => 's3://billing-fixture/billing/data/BILLING_PERIOD=2026-10/billing-' + suffix + '.csv.gz'),
    additionalInfo: { rowCount: 6 },
  }
  const manifestJson = JSON.stringify(manifest)
  const review = {
    format: 'aws-cur2-ses-outbound-v1',
    accountId: '123456789012',
    region: 'us-east-1',
    period: '2026-10',
    invoiceId: 'invoice-1',
    manifestSha256: createHash('sha256').update(manifestJson).digest('hex'),
    currency: 'USD',
    recipientUnits: 3,
    costMicros: 100,
  }
  const now = Date.UTC(2026, 10, 2)
  const verify = () => readSesCostReview(reviewPath, manifestPath, now)
  try {
    await Bun.write(manifestPath, manifestJson)
    await Bun.write(reviewPath, JSON.stringify(review))
    await writeChunk(join(root, 'billing-00001.csv.gz'), [row, ...extras])

    await expect(verify()).rejects.toThrow(/chunk could not be read/)
    await writeChunk(part, [free, paid])
    const verified = await verify()
    expect(verified).toMatchObject(review)
    expect(verified.sourceSha256).toMatch(/^[a-f0-9]{64}$/)
    expect((await verify()).sourceSha256).toBe(verified.sourceSha256)

    await Bun.write(reviewPath, JSON.stringify({ ...review, costMicros: 101 }))
    await expect(verify()).rejects.toThrow(/totals differ/)
    await Bun.write(reviewPath, JSON.stringify(review))

    await writeChunk(part, [free])
    await expect(verify()).rejects.toThrow(/row count/)
    await writeChunk(part, [modify({ identity_line_item_id: 'id-2', bill_invoice_id: '' }), paid])
    await expect(verify()).rejects.toThrow(/finalized invoice/)
    await writeChunk(part, [modify({ identity_line_item_id: 'id-1' }), paid])
    await expect(verify()).rejects.toThrow(/duplicate or missing line item/)

    const harmlessChange = paid.with(14, '"other provider description"')
    await writeChunk(part, [free, harmlessChange])
    expect((await verify()).sourceSha256).not.toBe(verified.sourceSha256)
    await Bun.write(manifestPath, manifestJson + '\n')
    await expect(verify()).rejects.toThrow(/manifest digest/)

    const withoutNet = (record: string[]) => record.filter((_, index) => columns[index] !== 'line_item_net_unblended_cost')
    const noDiscountSchema = withoutNet(columns)
    const noDiscountManifest = JSON.stringify({ ...manifest, columns: manifest.columns.filter(column => noDiscountSchema.includes(column.name)) })
    await Bun.write(manifestPath, noDiscountManifest)
    await Bun.write(reviewPath, JSON.stringify({ ...review, manifestSha256: createHash('sha256').update(noDiscountManifest).digest('hex') }))
    await writeChunk(join(root, 'billing-00001.csv.gz'), [row, ...extras].map(withoutNet), noDiscountSchema)
    await writeChunk(part, [free.with(12, '0'), paid].map(withoutNet), noDiscountSchema)
    expect(await verify()).toMatchObject({ recipientUnits: 3, costMicros: 100 })

    const verifyManifest = async (dataFiles: string[]) => {
      const json = JSON.stringify({
        ...manifest,
        exportArn: 'arn:aws:bcm-data-exports:us-east-1:123456789012:export:billing-fixture/837fcfce-f85b-4600-b333-b38a12c3a927',
        columns: manifest.columns.filter(column => noDiscountSchema.includes(column.name)),
        dataFiles,
      })
      await Bun.write(manifestPath, json)
      await Bun.write(reviewPath, JSON.stringify({ ...review, manifestSha256: createHash('sha256').update(json).digest('hex') }))
      return verify()
    }
    const versioned = manifest.dataFiles.map(uri => uri.replace('/BILLING_PERIOD=2026-10/', '/BILLING_PERIOD=2026-10/2026-11-02T00:00:00Z-fixture-execution/'))
    expect(await verifyManifest(versioned)).toMatchObject({ recipientUnits: 3, costMicros: 100 })
    await expect(verifyManifest([versioned[0]!, versioned[1]!.replace('00002', '00003')])).rejects.toThrow(/consecutive chunks/)
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})
