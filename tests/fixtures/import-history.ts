import { createHash } from 'node:crypto'
import { insert } from '../../app/Support/database'

export async function seedNewerImportRuns(workspaceId: number, projectId: number, count = 100) {
  for (let index = 0; index < count; index++) {
    const sourceHash = createHash('sha256').update('import-history-' + projectId + '-' + index).digest('hex')
    await insert('support_import_runs', {
      workspace_id: workspaceId, project_id: projectId, provider: 'intercom', source_hash: sourceHash,
      source_key: 'fixture/' + sourceHash, source_disk: 'local', source_name: 'history-fixture.json',
      source_bytes: 0, total_records: 0, status: 'completed',
    })
  }
}
