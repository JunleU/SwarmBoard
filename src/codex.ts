// Shared by the local server and the in-browser file importer.
// Keep a small allowlist of summaries. Never retain model reasoning, tool output or raw arguments.
import type { Action, Agent, Session, State } from './model.ts'

type ObjectValue = Record<string, unknown>
function obj(value: unknown): ObjectValue {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as ObjectValue) : {}
}
function parse(line: string) {
  try {
    return obj(JSON.parse(line))
  } catch {
    return {}
  }
}
function str(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}
function excerpt(value: unknown) {
  return str(value)
    .split(/\r?\n/, 1)[0]
    .replace(/(?:sk-|gh[pousr]_|github_pat_)[\w-]{8,}/gi, '•••')
    .replace(/((?:token|secret|password|api[_-]?key)\s*[:=]\s*|bearer\s+)\S+/gi, '$1•••')
    .slice(0, 120)
}
function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
}
function basename(value: unknown) {
  return excerpt(value).split(/[/\\]/).filter(Boolean).at(-1) || ''
}
function stateOf(value: unknown): State | undefined {
  const key = str(value) || Object.keys(obj(value))[0] || ''
  switch (key.toLowerCase()) {
    case 'completed':
      return 'done'
    case 'running':
      return 'running'
    case 'pendinginit':
    case 'pending_init':
      return 'waiting'
    case 'errored':
    case 'failed':
      return 'error'
    case 'interrupted':
    case 'shutdown':
      return 'stopped'
  }
}

interface Child {
  id: string
  time: number
  updated: number
  name: string
  role: string
  task: string
  state: State
}
export interface RecordData {
  agent: Agent
  children: Map<string, Child>
  spawnCalls: Map<string, { task: string; role: string }>
  waitingFor?: string
}
export function newRecord(): RecordData {
  return {
    agent: {
      id: '',
      name: '',
      role: '',
      project: '',
      task: '',
      model: '',
      state: 'idle',
      started: 0,
      updated: 0,
      usage: { input: 0, output: 0, total: 0 },
      tools: 0,
      samples: [],
      events: [],
    },
    children: new Map(),
    spawnCalls: new Map(),
  }
}

function sample(a: Agent, time: number) {
  const last = a.samples.at(-1)
  if (last?.calls === a.tools && last.tokens === a.usage.total) return
  a.samples.push({ time, tokens: a.usage.total, calls: a.tools })
  if (a.samples.length > 256) a.samples = a.samples.filter((_, i) => i % 2 === 0)
}

export function readLine(record: RecordData, line: string) {
  const entry = parse(line)
  const p = obj(entry.payload)
  const time = Date.parse(str(entry.timestamp) || str(p.timestamp))
  if (!Number.isFinite(time)) return
  const a = record.agent
  const event = (kind: Action, label: string, detail: string) => {
    a.events.push({ time, kind, label, detail })
    if (a.events.length > 200) a.events.shift()
  }
  const spawned = (id: string, name: string, role: string, task: string, state: State = 'running') => {
    if (!id || id === a.id) return
    const child = record.children.get(id)
    if (child) {
      child.name ||= name
      child.role ||= role
      child.task ||= task
    } else {
      record.children.set(id, { id, time, updated: time, name, role, task, state })
      event('spawn', '派生子智能体', name || role || id.slice(0, 8))
    }
  }
  const updateChildren = (statuses: ObjectValue) => {
    for (const [id, status] of Object.entries(statuses)) {
      const child = record.children.get(id)
      const state = stateOf(obj(status).status ?? status)
      if (!child || !state || (state === 'stopped' && child.state === 'done')) continue
      child.state = state
      child.updated = time
    }
  }
  if (entry.type === 'session_meta') {
    const spawn = obj(obj(obj(p.source).subagent).thread_spawn)
    a.id = str(p.id) || str(p.thread_id)
    a.parent = str(spawn.parent_thread_id) || str(p.parent_thread_id) || undefined
    a.name = excerpt(spawn.agent_nickname ?? p.agent_nickname) || basename(spawn.agent_path ?? p.agent_path)
    a.role = excerpt(spawn.agent_role ?? p.agent_role)
    a.project = basename(p.cwd)
    a.model = excerpt(p.model)
    a.started = time
    a.updated = time
    event('start', '创建会话', a.project || 'Codex')
    return
  }
  if (!a.id) return
  a.updated = Math.max(a.updated, time)
  if (entry.type === 'turn_context') {
    a.model = excerpt(p.model) || a.model
    a.project ||= basename(p.cwd)
    return
  }
  const type = str(p.type)
  if (entry.type === 'token_usage_record' || (entry.type === 'event_msg' && type === 'token_count')) {
    // Both events can describe the same response. They are thread totals, not deltas.
    const usage = obj(p.thread_token_usage ?? obj(p.info).total_token_usage)
    if (usage.total_tokens != null) {
      a.usage = {
        input: count(usage.input_tokens),
        output: count(usage.output_tokens),
        total: count(usage.total_tokens),
      }
      sample(a, time)
    }
    return
  }
  if (entry.type === 'response_item') {
    const callId = str(p.call_id)
    if (type === 'function_call_output') {
      if (record.waitingFor === callId) {
        const result = parse(str(p.output))
        updateChildren(obj(result.status ?? result.statuses))
        record.waitingFor = undefined
        if (a.state === 'waiting') a.state = 'running'
      }
      const call = record.spawnCalls.get(callId)
      if (call) {
        const result = parse(str(p.output))
        const id = str(result.agent_id ?? result.thread_id)
        spawned(id, excerpt(result.nickname ?? result.agent_nickname), call.role, call.task)
        record.spawnCalls.delete(callId)
      }
      return
    }
    if (type !== 'function_call' && type !== 'custom_tool_call' && type !== 'web_search_call') return
    a.tools++
    sample(a, time)
    const tool = excerpt(p.name) || type
    a.state = 'running'
    if (tool === 'spawn_agent' && callId) {
      const args = parse(str(p.arguments))
      record.spawnCalls.set(callId, { role: excerpt(args.agent_type), task: excerpt(args.message) })
      event('tool', '调用工具', tool)
    } else if (tool === 'wait' || tool === 'wait_agent') {
      a.state = 'waiting'
      record.waitingFor = callId
      event('wait', '等待子智能体', tool)
    } else if (tool === 'apply_patch') {
      const patch = str(p.input) || str(parse(str(p.arguments)).patch)
      const file = patch.match(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/m)?.[1]
      event('file', '修改文件', basename(file) || tool)
    } else if (tool === 'exec_command' || tool === 'shell' || tool === 'shell_command') {
      const args = parse(str(p.arguments))
      const cmd = args.cmd ?? args.command
      const bin = str(Array.isArray(cmd) ? cmd[0] : cmd).split(/\s+/)[0]
      event('command', '执行命令', /^[\w.-]+$/.test(bin) ? bin : tool)
    } else {
      event('tool', '调用工具', tool)
    }
    return
  }
  if (entry.type !== 'event_msg') return
  switch (type) {
    case 'item_completed':
    case 'user_message': {
      const item = obj(p.item)
      if (item.type === 'AgentMessage')
        event('message', '发送消息', item.phase === 'final_answer' ? '最终回复' : '进度更新')
      if (type !== 'user_message' && item.type !== 'UserMessage') break
      const content = Array.isArray(item.content) ? item.content.find((c) => obj(c).type === 'text') : null
      const text = excerpt(p.message ?? obj(content).text)
      if (!a.task && text && !text.startsWith('<')) a.task = text
      break
    }
    case 'task_started':
    case 'turn_started':
      a.state = 'running'
      event('start', '开始任务', a.model || 'Codex')
      break
    case 'collab_agent_spawn_end': {
      const id = str(p.new_thread_id) || str(p.new_agent_id)
      spawned(
        id,
        excerpt(p.new_agent_nickname ?? p.agent_nickname),
        excerpt(p.new_agent_role ?? p.agent_role),
        excerpt(p.prompt),
        stateOf(p.status),
      )
      break
    }
    case 'collab_waiting_begin':
      a.state = 'waiting'
      break
    case 'collab_waiting_end':
    case 'collab_close_end': {
      if (a.state === 'waiting') a.state = 'running'
      if (p.receiver_thread_id) updateChildren({ [str(p.receiver_thread_id)]: p.status })
      else updateChildren(obj(p.statuses ?? p.agent_statuses))
      break
    }
    case 'agent_message':
      event('message', '发送消息', p.phase === 'final_answer' ? '最终回复' : '进度更新')
      break
    case 'task_complete':
    case 'turn_complete':
      a.state = 'done'
      event('done', '完成任务', a.task || '本轮任务结束')
      break
    case 'turn_aborted':
      a.state = 'stopped'
      event('stopped', '任务中断', '当前轮次已停止')
      break
    case 'error':
      a.state = 'error'
      event('error', '任务出错', '请在 Codex 中查看错误信息')
  }
}

// Bound memory even for a single very long base64 image or command result.
export async function readChunks(record: RecordData, chunks: AsyncIterable<Uint8Array>, final = true) {
  const decoder = new TextDecoder()
  let tail = '',
    oversized = false,
    bytes = 0,
    committed = 0
  for await (const chunk of chunks) {
    bytes += chunk.byteLength
    const end = chunk.lastIndexOf(10)
    if (end >= 0) committed = bytes - chunk.byteLength + end + 1
    const lines = decoder.decode(chunk, { stream: true }).split('\n')
    for (let i = 0; i < lines.length; i++) {
      if (!oversized) tail += lines[i]
      if (tail.length > 2_000_000) {
        oversized = true
        tail = ''
      }
      if (i < lines.length - 1) {
        if (!oversized) readLine(record, tail)
        oversized = false
        tail = ''
      }
    }
  }
  // Live logs may end mid-write. Re-read an unfinished line on the next poll.
  if (!oversized && tail) {
    const last = tail + decoder.decode()
    if (final || parse(last).type) {
      readLine(record, last)
      committed = bytes
    }
  }
  return final ? bytes : committed
}

export function sessionsFrom(records: RecordData[], now = Date.now()): Session[] {
  const agents = new Map<string, Agent>()
  for (const { agent } of records) {
    if (agent.id) agents.set(agent.id, { ...agent })
  }
  for (const { agent, children } of records) {
    for (const child of children.values()) {
      let a = agents.get(child.id)
      if (!a) {
        a = {
          ...newRecord().agent,
          id: child.id,
          project: agent.project,
          started: child.time,
          updated: child.updated,
          state: child.state,
        }
        agents.set(child.id, a)
      }
      a.parent ||= agent.id
      a.name ||= child.name
      a.role ||= child.role
      a.task ||= child.task
      if (child.updated > a.updated) {
        a.state = child.state
        a.updated = child.updated
      }
    }
  }
  const groups = new Map<string, Session>()
  for (const a of agents.values()) {
    if ((a.state === 'running' || a.state === 'waiting') && now - a.updated > 15 * 60_000) a.state = 'idle'
    a.name ||= a.parent ? a.role || 'Agent ' + a.id.slice(0, 5) : 'Codex'
    a.task ||= a.role || (a.parent ? '子智能体' : '主智能体')
    a.project ||= 'Codex'
    const visited = new Set<string>()
    let root = a
    while (root.parent && agents.has(root.parent)) {
      visited.add(root.id)
      if (visited.has(root.parent)) {
        root.parent = undefined
        break
      }
      root = agents.get(root.parent)!
    }
    if (!groups.has(root.id)) groups.set(root.id, { id: root.id, agents: [root], updated: root.updated })
    const group = groups.get(root.id)!
    if (a !== root) group.agents.push(a)
    group.updated = Math.max(group.updated, a.updated)
  }
  // Discovery order is newest-first on disk. Keep established nodes in place as siblings arrive.
  for (const group of groups.values()) {
    const [root, ...rest] = group.agents
    group.agents = [root, ...rest.sort((a, b) => a.started - b.started)]
  }
  return Array.from(groups.values()).sort((a, b) => b.updated - a.updated)
}
