import { defineCommand } from '@stacksjs/cli'
import { inventoryIntercomConversations, writeIntercomCapture } from '../Support/intercom-capture'

export default defineCommand({
  name: 'support:intercom-inventory',
  description: 'Write a private capture plan of conversation IDs from the selected Intercom workspace.',
  options: {
    '--region <region>': { description: 'Intercom workspace region (us, eu, or au).' },
    '--output <path>': { description: 'New private capture plan file.' },
  },
  async handle({ region, output }) {
    if (!region || !output) throw new Error('Provide both --region and --output.')
    const { archive, summary } = await inventoryIntercomConversations(region, { token: process.env.INTERCOM_ACCESS_TOKEN?.trim() ?? '' })
    await writeIntercomCapture(output, archive)
    console.log(JSON.stringify(summary))
  },
})
