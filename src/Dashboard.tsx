import { useId, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCheck,
  CircleAlert,
  CircleStop,
  Clock3,
  Coins,
  FileCode2,
  FilePenLine,
  GitFork,
  ListFilter,
  MessageSquareText,
  Play,
  Pause,
  SquareTerminal,
  Terminal,
  Wrench,
} from 'lucide-react'
import { Avatar } from './Avatar.tsx'
import { type Agent, clock, compact, timeline, totals } from './model.ts'
import type { ViewProps } from './Graph.tsx'

const illustrativeTrends = [
  [0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 6, 6],
  [1, 1.2, 2, 1, 1, 3, 2, 2, 3.5, 4, 2, 2, 3, 2, 3, 5, 3.5, 3, 4.5, 3, 3],
  [2, 3, 6, 4, 4, 8, 7, 9, 7, 10, 13, 12, 9, 10, 15, 13, 15, 18, 16, 19],
  [3, 5, 8, 5, 3, 7, 10, 8, 6, 12, 9, 10, 14, 8, 11, 16, 12, 15, 19, 16],
]

function trends(agents: Agent[], now: number) {
  const result: number[][] = [[], [], [], []]
  const start = Math.min(...agents.map((a) => a.started))
  for (let i = 0; i < 20; i++) {
    const time = start + ((now - start) * i) / 19
    const current = agents.filter((a) => a.started <= time)
    result[0].push(current.length)
    result[1].push(current.filter((a) => a.state === 'running' || a.updated > time).length)
    const samples = current.map((a) => a.samples.findLast((s) => s.time <= time))
    result[2].push(samples.reduce((n, s) => n + (s?.tokens ?? 0), 0))
    result[3].push(samples.reduce((n, s) => n + (s?.calls ?? 0), 0))
  }
  return result
}

function Sparkline({ values, index }: { values: number[]; index: number }) {
  const id = useId()
  const min = Math.min(...values)
  const range = Math.max(1, Math.max(...values) - min)
  const ys = values.map((n) => 36 - ((n - min) * 30) / range)
  const step = 116 / (ys.length - 1)
  const line = ys
    .map((y, i) => {
      const x = i * step + 2
      if (!i) return 'M2 ' + y
      const mid = x - step / 2
      return `C${mid} ${ys[i - 1]} ${mid} ${y} ${x} ${y}`
    })
    .join('')
  return (
    <svg className="sparkline" viewBox="0 0 120 44" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      {index === 3 ? (
        ys.map((y, i) => (
          <rect
            key={i}
            x={i * 6 + 1}
            y={y}
            width="3.8"
            height={42 - y}
            fill="currentColor"
            opacity=".82"
            rx="1.9"
          />
        ))
      ) : (
        <>
          <path d={line + 'V44H2Z'} fill={`url(#${id})`} />
          <path d={line} stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

export function Metrics({ agents, now, demo }: { agents: Agent[]; now: number; demo: boolean }) {
  const { running, total, tools } = totals(agents)
  const rows = demo ? illustrativeTrends : trends(agents, now)
  const values = [agents.length, running, total, tools]
  return (
    <section className="metrics" aria-label="会话概览">
      {[Bot, Activity, Coins, SquareTerminal].map((Icon, i) => (
        <div className="metric panel" key={i}>
          <div className="metric-icon">
            <Icon size={23} strokeWidth={1.9} />
          </div>
          <div className="metric-copy">
            <span>{['智能体总数', '运行中', 'Token 用量', '工具调用'][i]}</span>
            <strong title={values[i].toLocaleString()}>{compact(values[i])}</strong>
          </div>
          <Sparkline values={rows[i]} index={i} />
        </div>
      ))}
    </section>
  )
}

const eventIcons = {
  command: Terminal,
  message: MessageSquareText,
  file: FilePenLine,
  read: FileCode2,
  done: CheckCheck,
  spawn: GitFork,
  wait: Clock3,
  error: CircleAlert,
  stopped: CircleStop,
  tool: Wrench,
  start: Play,
}
export function Events({
  agents,
  events,
  inspect,
}: Pick<ViewProps, 'agents' | 'inspect'> & { events: ReturnType<typeof timeline> }) {
  if (!events.length) return <div className="empty">暂无匹配的动态</div>
  return (
    <div className="timeline">
      {events.map(({ agent, time, label, detail, kind }, i) => {
        const Icon = eventIcons[kind]
        return (
          <button key={agent.id + time + '-' + i} onClick={() => inspect(agent)} title={detail}>
            <Avatar index={agents.indexOf(agent)} size={32} />
            <div className="event-content">
              <div>
                <strong>{agent.name}</strong>
                <span>{label}</span>
                <time>{clock(time)}</time>
              </div>
              <div className={'event-detail ' + kind}>
                <Icon />
                <span>{detail}</span>
              </div>
            </div>
          </button>
        )
      })}
    </div>
  )
}

export function Feed({
  agents,
  inspect,
  paused,
  toggle,
  open,
  fixed,
}: Pick<ViewProps, 'agents' | 'inspect'> & {
  paused: boolean
  toggle: () => void
  open: () => void
  fixed: boolean
}) {
  const [filter, setFilter] = useState('')
  const events = timeline(agents).filter((e) => !filter || e.agent.id === filter)
  return (
    <section className="panel feed">
      <div className="panel-title">
        <h2>
          {fixed ? '会话动态' : '实时动态'}
          {!fixed && <i className={paused ? 'live paused' : 'live'} />}
        </h2>
        <div className="actions">
          {!fixed && (
            <button className="icon" title={paused ? '继续更新看板' : '暂停更新看板'} onClick={toggle}>
              {paused ? <Play /> : <Pause />}
            </button>
          )}
          <label className={'filter icon' + (filter ? ' active' : '')} title="按智能体筛选">
            <ListFilter />
            <select aria-label="按智能体筛选" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">全部智能体</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="feed-scroll">
        <Events agents={agents} events={events.slice(0, 30)} inspect={inspect} />
      </div>
      <button className="view-all" onClick={open}>
        查看全部动态
        <ArrowRight size={15} />
      </button>
    </section>
  )
}
