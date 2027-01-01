import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, CircleCheck, Database, FileUp, Folder, HardDrive, Search, X } from 'lucide-react'
import { Avatar, colors } from './Avatar.tsx'
import { type Agent, type Session, dateTime, duration, elapsed, timeline, totals, compact } from './model.ts'
import { Events } from './Dashboard.tsx'
import { Status, type ViewProps } from './Graph.tsx'
import type { Data } from './useSessions.ts'

export function Modal({
  title,
  close,
  children,
  drawer = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  drawer?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current!.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'modal panel' + (drawer ? ' drawer' : '')}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-wrap">
        <div className="panel-title">
          <h2>{title}</h2>
          <button className="icon" title="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  )
}

export function Connect({ data, close }: { data: Data; close: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function load(files: FileList | null) {
    if (!files?.length || busy) return
    setBusy(true)
    setError('')
    try {
      await data.importFiles([...files])
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取文件失败')
    } finally {
      setBusy(false)
      if (file.current) file.current.value = ''
    }
  }
  return (
    <Modal title="接入 Codex 会话" close={close}>
      <div className="connect">
        <h3>
          <HardDrive />
          连接本机
        </h3>
        <p>
          只读扫描运行看板的电脑上的 <code>~/.codex/sessions</code>，支持 <code>CODEX_HOME</code>
          。请先在该电脑用 Codex 开始任务。
        </p>
        <div className="between">
          <span>
            {data.pending
              ? '正在扫描…'
              : data.localCount
                ? `发现 ${data.localCount} 个本机会话`
                : '未发现本机会话'}
          </span>
          <button
            className="primary"
            disabled={data.pending || busy}
            onClick={async () => {
              if (await data.refresh()) {
                data.switchTo('local')
                close()
              }
            }}
          >
            {data.localCount ? '查看本机会话' : '重新扫描'}
          </button>
        </div>
        {data.problem && <p className="warning">{data.problem}</p>}
        <hr />
        <h3>
          <FileUp />
          导入日志
        </h3>
        <p>同时选择主会话和子智能体的 rollout JSONL 文件以还原协作树。文件只在浏览器内解析，刷新后清除。</p>
        <input
          hidden
          type="file"
          multiple
          ref={file}
          accept=".jsonl"
          onChange={(e) => load(e.target.files)}
        />
        <button
          className="drop"
          disabled={busy}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void load(e.dataTransfer.files)
          }}
          onClick={() => file.current?.click()}
        >
          <FileUp />
          {busy ? '正在解析…' : '选择或拖入 JSONL 文件'}
        </button>
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        {data.importCount > 0 && (
          <button
            className="link"
            onClick={() => {
              data.switchTo('imported')
              close()
            }}
          >
            查看已导入的会话 ({data.importCount})
          </button>
        )}
        <hr />
        <div className="between">
          <h3>
            <Database />
            演示数据
          </h3>
          <button
            className="link"
            disabled={busy}
            onClick={() => {
              data.switchTo('demo')
              close()
            }}
          >
            使用演示会话
            <ChevronRight />
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function SearchBox({
  value,
  change,
  placeholder,
}: {
  value: string
  change: (v: string) => void
  placeholder: string
}) {
  return (
    <label className="search">
      <Search />
      <input
        type="search"
        value={value}
        aria-label={placeholder}
        placeholder={placeholder}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  )
}

export function EventLog({
  agents,
  inspect,
  close,
}: Pick<ViewProps, 'agents' | 'inspect'> & { close: () => void }) {
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(80)
  const entries = timeline(agents).filter((e) =>
    [e.label, e.detail, e.agent.name].join(' ').toLowerCase().includes(q.toLowerCase().trim()),
  )
  return (
    <Modal title="全部动态" close={close}>
      <SearchBox value={q} change={setQ} placeholder="搜索智能体、操作或文件" />
      <Events agents={agents} events={entries.slice(0, limit)} inspect={inspect} />
      {entries.length > limit && (
        <button className="view-all" onClick={() => setLimit(limit + 80)}>
          加载更多
        </button>
      )}
    </Modal>
  )
}

export function Details({
  agent,
  agents,
  inspect,
  now,
  close,
}: ViewProps & { agent: Agent; close: () => void }) {
  const parent = agents.find((a) => a.id === agent.parent)
  const [expanded, setExpanded] = useState(false)
  return (
    <Modal title="智能体详情" drawer close={close}>
      <div className="profile">
        <Avatar index={agents.indexOf(agent)} size={56} />
        <div>
          <h2>
            {agent.name} <Status state={agent.state} />
          </h2>
          <p>{agent.role || (agent.parent ? '子智能体' : '主智能体')}</p>
        </div>
      </div>
      <p className="task-info">{agent.task}</p>
      <dl>
        <dt>线程 ID</dt>
        <dd>{agent.id}</dd>
        {agent.parent && (
          <>
            <dt>父智能体</dt>
            <dd>
              {parent ? (
                <button className="link" onClick={() => inspect(parent)}>
                  {parent.name} <ChevronRight />
                </button>
              ) : (
                '未载入'
              )}
            </dd>
          </>
        )}
        <dt>模型</dt>
        <dd>{agent.model || '未记录'}</dd>
        <dt>开始时间</dt>
        <dd>{dateTime(agent.started)}</dd>
        <dt>最近活动</dt>
        <dd>{dateTime(agent.updated)}</dd>
        <dt>运行时长</dt>
        <dd>{duration(elapsed(agent, now), true)}</dd>
        <dt>工具调用</dt>
        <dd>{agent.tools}</dd>
        <dt>Token 用量</dt>
        <dd>
          {agent.usage.total.toLocaleString()}（输入 {compact(agent.usage.input)} · 输出{' '}
          {compact(agent.usage.output)}）
        </dd>
      </dl>
      <h3>最近动态</h3>
      <div className="detail-events">
        {agent.events.length ? (
          agent.events
            .slice(expanded ? 0 : -10)
            .reverse()
            .map((event, i) => (
              <div key={i}>
                <time>{dateTime(event.time).slice(11)}</time>
                <b>{event.label}</b>
                <span>{event.detail}</span>
              </div>
            ))
        ) : (
          <p>仅有父会话的派生记录。请一并载入子会话日志查看详情。</p>
        )}
      </div>
      {agent.events.length > 10 && (
        <button className="link" onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起' : '显示更多动态'}
        </button>
      )}
    </Modal>
  )
}

export function History({
  sessions,
  choose,
  current,
}: {
  sessions: Session[]
  choose: (s: Session) => void
  current: string
}) {
  const [query, setQuery] = useState('')
  const results = sessions.filter(({ agents, id }) =>
    [agents[0].project, agents[0].task, id].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  )
  return (
    <section className="panel report">
      <div className="panel-title">
        <h2>会话记录 · {results.length}</h2>
        <SearchBox value={query} change={setQuery} placeholder="搜索项目、任务或线程 ID" />
      </div>
      {results.map((s) => {
        const root = s.agents[0]
        return (
          <button key={s.id} className="history-row" onClick={() => choose(s)}>
            <Folder />
            <span>
              <b>
                {root.project}
                {current === s.id && <CircleCheck size={15} />}
              </b>
              <small>{root.task}</small>
            </span>
            <Status state={root.state} />
            <span>{s.agents.length} 个智能体</span>
            <span>{compact(totals(s.agents).total)} Token</span>
            <time>{dateTime(s.updated)}</time>
            <ChevronRight />
          </button>
        )
      })}
      {!results.length && <div className="empty">没有匹配的会话</div>}
    </section>
  )
}

export function UsageReport({ agents, inspect }: Pick<ViewProps, 'agents' | 'inspect'>) {
  const sum = totals(agents)
  return (
    <section className="panel report">
      <div className="panel-title">
        <h2>Token 分布</h2>
        <span>
          输入 {sum.input.toLocaleString()} · 输出 {sum.output.toLocaleString()}
        </span>
      </div>
      <div className="usage-bars">
        {agents.map((a, i) => (
          <div
            key={a.id}
            title={a.name + ' · ' + a.usage.total}
            style={{ backgroundColor: colors[i % colors.length], flex: a.usage.total }}
          />
        ))}
      </div>
      <div className="usage-row labels">
        <span>智能体</span>
        <span>输入</span>
        <span>输出</span>
        <span>总用量</span>
        <span>占比</span>
        <span>工具调用</span>
      </div>
      {agents.map((a, i) => (
        <button key={a.id} className="usage-row" onClick={() => inspect(a)}>
          <span>
            <Avatar index={i} size={34} />
            <b>{a.name}</b>
          </span>
          {[a.usage.input, a.usage.output, a.usage.total].map((n, j) => (
            <span key={j}>{n.toLocaleString()}</span>
          ))}
          <span style={{ color: colors[i % colors.length] }}>
            {((a.usage.total * 100) / (sum.total || 1)).toFixed(1)}%
          </span>
          <span>{a.tools}</span>
        </button>
      ))}
    </section>
  )
}
