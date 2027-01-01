import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Clock3,
  Coins,
  Crown,
  Focus,
  List,
  Maximize,
  Minus,
  Network,
  Plus,
  X,
} from 'lucide-react'
import { type Agent, compact, duration, elapsed, states } from './model.ts'
import { Avatar } from './Avatar.tsx'
import { layout, link } from './tree.ts'

export function Status({ state }: { state: Agent['state'] }) {
  return (
    <span className={'status ' + state}>
      {state === 'done' ? <CheckCircle2 size={12} strokeWidth={2.4} /> : <i />}
      {states[state]}
    </span>
  )
}

export interface ViewProps {
  agents: Agent[]
  now: number
  inspect: (a: Agent) => void
}

function Tree({ agents, now, inspect }: ViewProps) {
  const canvas = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 850, h: 510 })
  const drag = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => {
      setSize({ w: contentRect.width, h: contentRect.height })
    })
    observer.observe(canvas.current!)
    return () => observer.disconnect()
  }, [])
  const { w, h } = size
  const mobile = w < 620
  const cardW = mobile ? Math.min(146, Math.floor((w - 48) / 3)) : 224
  const cardH = mobile ? 96 : 106
  const gapX = mobile ? 12 : Math.min(105, Math.max(26, (w - 3 * cardW - 88) / 2))
  const gapY = Math.min(88, Math.max(mobile ? 28 : 36, (h - 3 * cardH - 100) / 2))
  const tree = layout(agents, cardW, cardH, gapX, gapY)
  const fit = Math.min(1.12, (w - 24) / tree.width, (h - 76) / tree.height)
  const auto = Math.min(1, (w - (mobile ? 24 : 48)) / tree.width, (h - (mobile ? 80 : 92)) / tree.height)
  const base = Math.max(0.76, auto)
  const scale = base * zoom
  function reset(factor = 1) {
    setZoom(factor)
    setPan({ x: 0, y: 0 })
  }
  const minZoom = Math.min(0.45, fit / base)
  function changeZoom(delta: number) {
    setZoom((z) => Math.min(2, Math.max(minZoom, +(z + delta).toFixed(2))))
  }
  return (
    <div className="canvas" ref={canvas}>
      <div
        className="pan-area"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          drag.current = { x: e.clientX, y: e.clientY, dx: pan.x, dy: pan.y, moved: false }
        }}
        onPointerMove={(e) => {
          const start = drag.current
          if (!start || !e.buttons) return
          const dx = e.clientX - start.x,
            dy = e.clientY - start.y
          if (!start.moved && Math.hypot(dx, dy) < 4) return
          start.moved = true
          e.currentTarget.setPointerCapture(e.pointerId)
          setPan({ x: dx + start.dx, y: dy + start.dy })
        }}
        onClickCapture={(e) => {
          if (e.detail && drag.current?.moved) e.stopPropagation()
        }}
        onPointerUp={() => {
          if (drag.current && !drag.current.moved) drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
      >
        <div
          className={mobile ? 'tree mini' : 'tree'}
          style={{
            width: tree.width,
            height: tree.height,
            transform: `translate(${(w - tree.width * scale) / 2 + pan.x}px, ${Math.max(mobile ? 12 : 22, (h - 44 - tree.height * scale) / 2) + pan.y}px) scale(${scale})`,
          }}
        >
          <svg width={tree.width} height={tree.height} className="edges" aria-hidden>
            {agents.slice(1).map((agent) => {
              const parent = tree.points.get(agent.parent!)!
              const child = tree.points.get(agent.id)!
              const path = link(parent, child, cardW, cardH)
              return (
                <g key={agent.id} className={'edge ' + agent.state}>
                  <path d={path} />
                  {agent.state === 'running' && <path className="flow" d={path} pathLength={100} />}
                  <circle cx={parent.x + cardW / 2} cy={parent.y + cardH} r="3.8" />
                  <circle cx={child.x + cardW / 2} cy={child.y} r="3.8" />
                </g>
              )
            })}
          </svg>
          {agents.map((agent, index) => {
            const { x, y } = tree.points.get(agent.id)!
            return (
              <button
                key={agent.id}
                onClick={() => inspect(agent)}
                title={agent.task}
                className={'node' + (index === 0 ? ' root-node' : '')}
                style={{ left: x, top: y, width: cardW, height: cardH }}
              >
                <div className="node-main">
                  <Avatar index={index} size={45} />
                  <div className="node-copy">
                    <div className="node-title">
                      <strong>{agent.name}</strong>
                      {index === 0 && <Crown size={15} />}
                      <Status state={agent.state} />
                    </div>
                    <div className="task">{agent.task}</div>
                  </div>
                </div>
                <div className="node-meta">
                  <span>
                    <Coins />
                    {compact(agent.usage.total)}
                  </span>
                  <span>
                    <Clock3 />
                    {duration(elapsed(agent, now))}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
      <div className="graph-controls">
        <div className="zoom">
          <button title="缩小" onClick={() => changeZoom(-0.1)} disabled={zoom <= minZoom}>
            <Minus />
          </button>
          <button title="重置视图" onClick={() => reset()}>
            {Math.round(zoom * 100)}%
          </button>
          <button title="放大" onClick={() => changeZoom(0.1)} disabled={zoom >= 2}>
            <Plus />
          </button>
        </div>
        <button title="适应画布" onClick={() => reset(fit / base)}>
          <Focus />
        </button>
      </div>
      <div className="legend">
        {Object.entries(states).map(([s, label]) => {
          const n = agents.filter((a) => a.state === s).length
          return n ? (
            <span key={s} className={s}>
              <i />
              {label} {n}
            </span>
          ) : null
        })}
      </div>
    </div>
  )
}

function AgentList({ agents, now, inspect }: ViewProps) {
  return (
    <div className="agent-list">
      <div>
        <span>智能体 / 任务</span>
        <span>状态</span>
        <span>Token</span>
        <span>时长</span>
      </div>
      {agents.map((a, i) => (
        <button key={a.id} onClick={() => inspect(a)}>
          <span>
            <Avatar index={i} size={38} />
            <span>
              <b>{a.name}</b>
              <small>{a.task}</small>
            </span>
          </span>
          <Status state={a.state} />
          <span>{compact(a.usage.total)}</span>
          <span>{duration(elapsed(a, now))}</span>
        </button>
      ))}
    </div>
  )
}

export function Graph(props: ViewProps) {
  const [list, setList] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const body = (
    <>
      <div className="panel-title">
        <h2>智能体{list ? '列表' : '拓扑'}</h2>
        <div className="actions">
          <div className="segmented">
            <button aria-pressed={!list} onClick={() => setList(false)}>
              <Network />
              拓扑
            </button>
            <button aria-pressed={list} onClick={() => setList(true)}>
              <List />
              列表
            </button>
          </div>
          <span className="divide" />
          <button
            className="icon"
            title={expanded ? '退出全屏' : '全屏显示'}
            onClick={() => {
              if (expanded) dialog.current?.close()
              else {
                dialog.current?.showModal()
                setExpanded(true)
              }
            }}
          >
            {expanded ? <X /> : <Maximize />}
          </button>
        </div>
      </div>
      {list ? <AgentList {...props} /> : <Tree {...props} />}
    </>
  )
  return (
    <>
      <section className="panel graph">{!expanded && body}</section>
      <dialog className="panel expanded" ref={dialog} onClose={() => setExpanded(false)}>
        {expanded && body}
      </dialog>
    </>
  )
}
