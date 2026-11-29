import { defineCommand } from '@stacksjs/cli'
import { readSesCostReview } from '../Support/ses-cost-source'
import { previewSesOutboundCosts } from '../Support/ses-cost-preview'

export default defineCommand({
  name: 'support:ses-cost-preview',
  description: 'Compare a reviewed AWS SES outbound invoice pool with signed local send evidence.',
  options: {
    '--file <path>': { description: 'Path to the reviewed AWS CUR 2.0 pool JSON.' },
    '--source <path>': { description: 'Path to the original AWS Data Exports manifest beside its gzip CSV chunks.' },
  },
  async handle(options) {
    if (typeof options.file !== 'string' || !options.file) throw new TypeError('Provide a normalized AWS SES invoice pool with --file.')
    if (typeof options.source !== 'string' || !options.source) throw new TypeError('Provide the original AWS Data Exports manifest with --source.')
    const preview = await previewSesOutboundCosts(await readSesCostReview(options.file, options.source))
    console.log(JSON.stringify(preview))
    if (preview.state !== 'matched') process.exitCode = 1
  },
})
