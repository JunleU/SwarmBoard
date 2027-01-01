import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChartNoAxesColumn,
  ChevronDown,
  Clock3,
  Folder,
  History as HistoryIcon,
  LayoutDashboard,
  Moon,
  Plus,
  Settings,
  Sun,
  Check,
} from 'lucide-react'
import codexLogo from '@lobehub/icons-static-svg/icons/codex.svg'
import '@fontsource-variable/inter'
import './styles.css'
import { type Agent, type Session, duration, dateTime } from './model.ts'
import { sources, useSessions } from './useSessions.ts'
import { RobotPaints } from './Avatar.tsx'
import { Graph } from './Graph.tsx'
import { Feed, Metrics } from './Dashboard.tsx'
import { Connect, Details, EventLog, History, Modal, UsageReport } from './Panels.tsx'

const tabs = [
  ['总览', LayoutDashboard],
  ['会话历史', HistoryIcon],
  ['用量分析', ChartNoAxesColumn],
] as const
type Popup = 'connect' | 'settings' | 'log' | null

function App() {
  const [tab, setTab] = useState(0)
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')
  const [menu, setMenu] = useState(false)
  const [popup, setPopup] = useState<Popup>(null)
  const [selected, setSelected] = useState('')
  const data = useSessions()
  const { session, sessions, source, now, paused } = data
  const agents = session?.agents || []
  const root = agents[0]
  const currentAgent = agents.find((a) => a.id === selected)
  const live = source !== 'imported' && agents.some((a) => a.state === 'running' || a.state === 'waiting')
  const time = live && !(source === 'local' && data.problem) ? now : session?.updated || now
  const inspect = (a: Agent) => setSelected(a.id)

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => {
    if (!menu) return
    function away(e: Event) {
      if (!(e.target as Element).closest('.session-menu')) setMenu(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('click', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('click', away)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])
  const close = () => setPopup(null)
  function choose(s: Session) {
    data.switchTo(source!, s.id)
    setTab(0)
    setMenu(false)
  }

  return (
    <>
      <RobotPaints />
      <header className="topbar">
        <div className="wrap">
          <button className="brand" onClick={() => setTab(0)}>
            <img src="/swarm.svg" alt="" />
            SwarmBoard
          </button>
          <nav aria-label="主导航">
            {tabs.map(([name, Icon], i) => (
              <button key={name} aria-current={tab === i ? 'page' : undefined} onClick={() => setTab(i)}>
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button className="source" onClick={() => setPopup('connect')}>
              <img src={codexLogo} alt="" />
              Codex
              {source && <span>{sources[source]}</span>}
              <ChevronDown />
            </button>
            <span className="divide" />
            <button className="icon" title={dark ? '切换浅色' : '切换深色'} onClick={() => setDark(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </button>
            <button className="icon" title="看板设置" onClick={() => setPopup('settings')}>
              <Settings />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="toolbar">
          <h1>{tab === 0 ? '智能体看板' : tabs[tab][0]}</h1>
          {root && tab !== 1 && (
            <>
              <span className="divide" />
              <div className="session-menu">
                <button className="project" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                  <Folder />
                  <span>{root.project}</span>
                  <ChevronDown />
                </button>
                {menu && (
                  <div className="menu panel">
                    <div>切换会话</div>
                    {sessions.map((s) => (
                      <button key={s.id} onClick={() => choose(s)}>
                        <span>
                          <b>{s.agents[0].project}</b>
                          <small>
                            {dateTime(s.updated)} · {s.agents.length} 个智能体
                          </small>
                        </span>
                        {s.id === session.id && <Check />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
          <div className="toolbar-right">
            {root && tab !== 1 && (
              <div className="runtime">
                <Clock3 />
                {paused ? '已暂停更新' : '运行时长'}
                <b>{duration(time - root.started, true)}</b>
              </div>
            )}
            <button className="primary" onClick={() => setPopup('connect')}>
              <Plus size={18} />
              接入会话
            </button>
          </div>
        </div>
        {data.note && <div className="warning note">{data.note}</div>}
        {root ? (
          tab === 1 ? (
            <History sessions={sessions} current={session.id} choose={choose} />
          ) : (
            <>
              <Metrics agents={agents} now={time} demo={source === 'demo' && live} />
              {tab === 2 ? (
                <UsageReport agents={agents} inspect={inspect} />
              ) : (
                <div className="workspace" key={session.id}>
                  <Graph agents={agents} now={time} inspect={inspect} />
                  <Feed
                    agents={agents}
                    inspect={inspect}
                    fixed={!live}
                    paused={paused}
                    toggle={() => data.setPaused(!paused)}
                    open={() => setPopup('log')}
                  />
                </div>
              )}
            </>
          )
        ) : (
          <div className="panel empty">
            {data.pending ? '正在读取会话…' : '暂无会话，请接入 Codex 或选择演示数据。'}
          </div>
        )}
      </main>
      {popup === 'connect' && <Connect data={data} close={close} />}
      {popup === 'settings' && (
        <Modal title="看板设置" close={close}>
          <div className="settings">
            <label>
              外观
              <select value={dark ? 'dark' : 'light'} onChange={(e) => setDark(e.target.value === 'dark')}>
                <option value="light">浅色</option>
                <option value="dark">深色</option>
              </select>
            </label>
            <label>
              本机会话刷新间隔
              <select value={data.interval} onChange={(e) => data.changeInterval(Number(e.target.value))}>
                {[1, 3, 5, 10, 30].map((s) => (
                  <option key={s} value={s}>
                    {s} 秒
                  </option>
                ))}
              </select>
            </label>
            <hr />
            <p>
              本机模式只读访问 Codex 日志，状态根据最新事件推断。运行或等待超过 15
              分钟未更新时显示「无活动」。
            </p>
            <p>导入模式为静态快照。演示模式每 10 秒模拟一条动态，趋势图为示意数据。</p>
          </div>
        </Modal>
      )}
      {popup === 'log' && <EventLog agents={agents} inspect={inspect} close={close} />}
      {currentAgent && (
        <Details
          key={selected}
          agents={agents}
          agent={currentAgent}
          now={time}
          inspect={inspect}
          close={() => setSelected('')}
        />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
