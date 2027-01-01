import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newRecord, readChunks, readLine, sessionsFrom } from '../src/codex.ts'
import { totals } from '../src/model.ts'
import { layout } from '../src/tree.ts'

const now = Date.parse('2026-04-15T04:00:00Z')
function line(type: string, payload: object, seconds = 0) {
  return JSON.stringify({ type, timestamp: new Date(now + seconds * 1000), payload })
}
const meta = (id: string, parent?: string) =>
  line('session_meta', {
    id,
    cwd: '/private/hello-world',
    source: parent
      ? {
          subagent: {
            thread_spawn: { parent_thread_id: parent, agent_nickname: 'Atlas', agent_role: 'worker' },
          },
        }
      : 'cli',
  })
const event = (type: string, fields = {}, seconds = 0) => line('event_msg', { type, ...fields }, seconds)
const usage = { input_tokens: 321, output_tokens: 3, total_tokens: 324 }
function log(...lines: string[]) {
  const record = newRecord()
  for (const l of lines) readLine(record, l)
  return record
}

test('CLI 0.172 item events and duplicate cumulative token records', () => {
  const r = log(
    meta('root'),
    event('task_started'),
    line('turn_context', { model: 'gpt-5.4' }),
    event('item_completed', { item: { type: 'UserMessage', content: [{ type: 'text', text: '验证看板' }] } }),
    event('item_completed', {
      item: { type: 'AgentMessage', content: [{ type: 'Text', text: 'private reply' }] },
    }),
    line('token_usage_record', { thread_token_usage: usage }),
    event('token_count', { info: { total_token_usage: usage } }),
    event('token_count', { info: null }),
    event('task_complete'),
  )
  assert.equal(r.agent.model, 'gpt-5.4')
  assert.equal(r.agent.task, '验证看板')
  assert.equal(r.agent.state, 'done')
  assert.deepEqual(r.agent.usage, { total: 324, input: 321, output: 3 })
  assert.equal(r.agent.samples.length, 1)
  assert.ok(!JSON.stringify(r).includes('private reply'))
})

test('combine out-of-order child logs, spawn summaries and grandchildren once', () => {
  const root = log(
    meta('root'),
    event('user_message', { message: '重构看板' }),
    event('collab_agent_spawn_end', { new_thread_id: 'child', prompt: '处理缓存', status: 'running' }),
    event('collab_agent_spawn_end', { new_thread_id: 'missing', new_agent_nickname: 'Vega' }),
    event('collab_waiting_end', { statuses: { missing: { completed: 'hidden result' } } }, 30),
  )
  const child = log(
    meta('child', 'root'),
    event('token_count', { info: { total_token_usage: usage } }),
    event('task_complete', {}, 10),
  )
  const grand = log(meta('second', 'child'), event('turn_aborted', {}, 9))
  const sessions = sessionsFrom([grand, root, child, child, log(meta('other'))], now)
  assert.equal(sessions.length, 2)
  const [r, g, c, m] = sessions[0].agents
  assert.equal(r.id, 'root')
  assert.equal(g.parent, 'child')
  assert.equal(g.state, 'stopped')
  assert.equal(c.task, '处理缓存')
  assert.equal(c.name, 'Atlas')
  assert.equal(c.state, 'done')
  assert.equal(m.name, 'Vega')
  assert.equal(m.state, 'done')
  assert.equal(totals(sessions[0].agents).total, 324)
  const tree = layout(sessions[0].agents, 100, 100, 24, 40)
  assert.equal(tree.width, 224)
  assert.deepEqual(tree.points.get('root'), { x: 62, y: 0 })
  assert.equal(tree.points.get('second')?.y, 280)
})

test('recognize spawn tool output without a child rollout and without double counting', () => {
  const r = log(
    meta('r'),
    line('response_item', {
      type: 'function_call',
      name: 'spawn_agent',
      call_id: 'abc',
      arguments: JSON.stringify({ agent_type: 'worker', message: '修复问题' }),
    }),
    line('response_item', {
      type: 'function_call_output',
      call_id: 'abc',
      output: '{"agent_id":"worker-id","nickname":"Lyra"}',
    }),
    event('collab_agent_spawn_end', { new_thread_id: 'worker-id' }),
  )
  const [root, child] = sessionsFrom([r], now)[0].agents
  assert.equal(child.name, 'Lyra')
  assert.equal(child.role, 'worker')
  assert.equal(child.task, '修复问题')
  assert.equal(root.events.filter((e) => e.kind === 'spawn').length, 1)
  assert.equal(root.tools, 1)
  readLine(r, line('response_item', { type: 'function_call', name: 'wait_agent', call_id: 'wait' }))
  assert.equal(r.agent.state, 'waiting')
  readLine(
    r,
    line('response_item', {
      type: 'function_call_output',
      call_id: 'wait',
      output: '{"status":{"worker-id":{"completed":"hidden result"}}}',
    }),
  )
  assert.equal(r.agent.state, 'running')
  assert.equal(sessionsFrom([r], now)[0].agents[1].state, 'done')
})

test('only allowlisted task and tool summaries reach the snapshot', () => {
  const r = log(
    meta('x'),
    event('user_message', { message: '检查 password=private\nprivate' }),
    line('response_item', {
      type: 'function_call',
      name: 'exec_command',
      arguments: '{"cmd":"git status private"}',
    }),
    line('response_item', { type: 'function_call_output', output: 'private' }),
    line('response_item', {
      type: 'custom_tool_call',
      name: 'apply_patch',
      input: '*** Update File: private/test.ts\n+private',
    }),
    line('response_item', { type: 'reasoning', text: 'private' }),
  )
  const snapshot = sessionsFrom([r], now)
  assert.equal(r.agent.tools, 2)
  assert.deepEqual(
    r.agent.events.map((e) => e.detail),
    ['hello-world', 'git', 'test.ts'],
  )
  assert.ok(!JSON.stringify(snapshot).includes('private'))
})

test('handle absent parents, stale waits and invalid cyclic metadata', () => {
  const a = log(meta('a', 'b'), event('task_started'))
  const b = log(meta('b', 'a'), event('collab_waiting_begin'))
  const c = log(meta('c', 'unknown'), event('error'))
  const groups = sessionsFrom([a, b, c], now + 20 * 60_000)
  assert.equal(groups.length, 2)
  assert.equal(groups[0].agents.length, 2)
  assert.equal(groups[0].agents[0].state, 'idle')
  assert.equal(groups[1].agents[0].state, 'error')
  assert.equal(sessionsFrom([a, b], now)[0].agents[0].state, 'waiting')
})

test('stream chunks across UTF-8 boundaries, malformed and oversized lines', async () => {
  const r = newRecord()
  const text = [
    meta('x'),
    '!bad json',
    'x'.repeat(2_000_001),
    event('user_message', { message: '你好' }),
  ].join('\n')
  const bytes = Buffer.from(text)
  const cut = bytes.indexOf('你好') + 1
  await readChunks(
    r,
    (async function* () {
      yield bytes.subarray(0, cut)
      yield bytes.subarray(cut)
    })(),
  )
  assert.equal(r.agent.task, '你好')
})
