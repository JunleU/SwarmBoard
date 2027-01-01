export const states = {
  running: '运行中',
  done: '已完成',
  waiting: '等待中',
  error: '失败',
  stopped: '已中断',
  idle: '无活动',
}
export type State = keyof typeof states
export type Action =
  | 'start'
  | 'spawn'
  | 'file'
  | 'read'
  | 'command'
  | 'tool'
  | 'message'
  | 'wait'
  | 'done'
  | 'error'
  | 'stopped'

export interface Activity {
  time: number
  kind: Action
  label: string
  detail: string
}
export interface Usage {
  input: number
  output: number
  total: number
}
export interface Agent {
  id: string
  parent?: string
  name: string
  role: string
  project: string
  task: string
  model: string
  state: State
  started: number
  updated: number
  usage: Usage
  tools: number
  events: Activity[]
  // Cumulative usage samples for sparklines.
  samples: { time: number; tokens: number; calls: number }[]
}
export interface Session {
  id: string
  agents: Agent[]
  updated: number
}
export interface Snapshot {
  sessions: Session[]
  skipped: number
  limited: boolean
}
export const empty: Snapshot = { sessions: [], skipped: 0, limited: false }

export function totals(agents: Agent[]) {
  const acc = { total: 0, input: 0, output: 0, tools: 0, running: 0 }
  for (const a of agents) {
    acc.total += a.usage.total
    acc.input += a.usage.input
    acc.output += a.usage.output
    acc.tools += a.tools
    if (a.state === 'running') acc.running++
  }
  return acc
}

export function timeline(agents: Agent[]) {
  return agents
    .flatMap((agent) => agent.events.map((event) => ({ ...event, agent })))
    .reverse()
    .sort((a, b) => b.time - a.time)
}

export const compact = (n: number) => {
  const unit = n >= 1e6 ? 1e6 : n >= 1000 ? 1000 : 1
  return unit === 1 ? String(n) : `${+(n / unit).toFixed(1)}${unit === 1000 ? 'K' : 'M'}`
}
export const pad = (n: number) => String(n).padStart(2, '0')
export const clock = (ms: number) => new Date(ms).toTimeString().slice(0, 8)
export function dateTime(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${clock(ms)}`
}
export function duration(ms: number, full = false) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(seconds / 3600)
  return (
    (full || hours ? pad(hours) + ':' : '') + pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60)
  )
}
export function elapsed(a: Agent, now: number) {
  return (a.state === 'running' || a.state === 'waiting' ? now : a.updated) - a.started
}
