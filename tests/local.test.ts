import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtemp, mkdir, appendFile, writeFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { localApi, localReader } from '../server/local.ts'

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'swarm-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
const row = (type: string, payload: object) => JSON.stringify({ timestamp: new Date(), type, payload })
const meta = row('session_meta', { id: 'one' })

test('incremental scans read only new complete records and handle truncation', async (t) => {
  const root = await fixture(t)
  const dir = join(root, '2026', '04', '15')
  await mkdir(dir, { recursive: true })
  const path = join(dir, 'rollout-test.jsonl')
  const scan = localReader(root)
  const command = row('response_item', { type: 'function_call', name: 'exec_command' })
  await writeFile(path, [meta, command, command.slice(0, 36)].join('\n'))
  await symlink(path, join(root, 'linked.jsonl'))
  assert.equal((await scan()).sessions[0].agents[0].tools, 1)
  await appendFile(path, command.slice(36))
  assert.equal((await scan()).sessions[0].agents[0].tools, 2)
  await appendFile(path, '\n' + row('event_msg', { type: 'task_complete' }) + '\n')
  assert.equal((await scan()).sessions[0].agents[0].state, 'done')
  assert.equal((await scan()).sessions[0].agents[0].tools, 2)
  await writeFile(path, row('session_meta', { id: 'two' }))
  assert.equal((await scan()).sessions[0].id, 'two')
  await rm(path)
  assert.deepEqual((await scan()).sessions, [])
})

test('API only permits same-origin local reads with the custom header', async (t) => {
  const dir = await fixture(t)
  await writeFile(join(dir, 'session.jsonl'), meta + '\n')
  const handle = localApi(dir)
  const server = createServer((req, res) => handle(req, res, () => res.writeHead(404).end()))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const url = 'http://127.0.0.1:' + address.port + '/api/codex'
  const headers = { 'X-SwarmBoard': 'local' }
  assert.equal((await fetch(url)).status, 403)
  assert.equal((await fetch(url, { headers: { ...headers, Origin: 'https://example.org' } })).status, 403)
  assert.equal((await fetch(url, { headers, method: 'POST' })).status, 403)
  const res = await fetch(url, { headers })
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal((await res.json()).sessions[0].id, 'one')
})
