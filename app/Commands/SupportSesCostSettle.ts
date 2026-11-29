import { defineCommand } from '@stacksjs/cli'
import { readSesCostReview } from '../Support/ses-cost-source'
import { settleSesInvoice } from '../Support/ses-cost-settlement'

export default defineCommand({
  name: 'support:ses-cost-settle',
  description: 'Apply an approved finalized SES billing pool or correction to the scoped wallet holds.',
  options: {
    '--file <path>': { description: 'Path to the reviewed AWS CUR 2.0 pool JSON.' },
    '--source <path>': { description: 'Path to the original AWS Data Exports manifest beside its gzip CSV chunks.' },
    '--approve <digest>': { description: 'Exact approval digest from the read-only cost preview.' },
    '--reason <text>': { description: 'Protected case reference and reason for this invoice revision.' },
  },
  async handle(options) {
    if (typeof options.file !== 'string' || !options.file) throw new TypeError('Provide a reviewed invoice pool with --file.')
    if (typeof options.source !== 'string' || !options.source) throw new TypeError('Provide the original AWS Data Exports manifest with --source.')
    const result = await settleSesInvoice(await readSesCostReview(options.file, options.source), options.approve, options.reason)
    console.log(JSON.stringify(result))
  },
})
