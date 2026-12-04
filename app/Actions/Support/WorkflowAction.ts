import { Action } from '@stacksjs/actions/runtime'
import { one, query } from '../../Support/database'
import { agentProject, member, object } from '../../Support/service'
import { identifier, SupportError, fail } from '../../Support/errors'
import { createWorkflow, listWorkflows, pauseWorkflow, publishWorkflow, saveDraft } from '../../Support/workflows'

export function workflowAction(operation: 'list' | 'create' | 'draft' | 'publish' | 'pause' | 'runs' | 'run') {
  return new Action({
    name: `Support workflow ${operation}`, apiResponse: false, method: ['list', 'runs', 'run'].includes(operation) ? 'GET' : 'POST',
    async handle(request) {
      try {
        const account = await request.user()
        if (!account) fail(401, 'unauthorized', 'Sign in to continue.')
        const userId = Number(account.id), project = await agentProject(userId, request.getParam('project'))
        const input = object(request.all()), id = request.getParam('id')
        if (JSON.stringify(input).length > 65536) fail(413, 'body_too_large', 'Workflow input exceeds the request bound.')
        let body: unknown
        if (operation === 'list') body = { ...await listWorkflows(project) }
        else if (operation === 'create') body = { workflow: await createWorkflow(project, input, userId) }
        else if (operation === 'draft') body = { workflow: await saveDraft(project, id, input, userId) }
        else if (operation === 'publish') body = await publishWorkflow(project, id, userId)
        else if (operation === 'pause') body = await pauseWorkflow(project, id, userId)
        else {
          await member(userId, Number(project.workspace_id), ['owner', 'admin'])
          if (operation === 'runs') body = { runs: await query('SELECT id, workflow_id, workflow_version_id, event_id, status, cursor, step_count, attempts, available_at, last_error, created_at, updated_at FROM support_workflow_runs WHERE project_id = ? AND workspace_id = ? ORDER BY id DESC LIMIT 100', [project.id, project.workspace_id]) }
          else {
            const run = await one('SELECT * FROM support_workflow_runs WHERE id = ? AND project_id = ? AND workspace_id = ?', [identifier(id), project.id, project.workspace_id])
            if (!run) fail(404, 'not_found', 'Workflow run not found.')
            body = { run, steps: await query('SELECT step_id, type, result, created_at FROM support_workflow_steps WHERE workflow_run_id = ? AND project_id = ? AND workspace_id = ? ORDER BY id ASC LIMIT 500', [run.id, project.id, project.workspace_id]) }
          }
        }
        return Response.json(body, { status: operation === 'create' ? 201 : 200, headers: { 'Cache-Control': 'no-store' } })
      }
      catch (error) {
        if (error instanceof SupportError) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers: { 'Cache-Control': 'no-store' } })
        throw error
      }
    },
  })
}
