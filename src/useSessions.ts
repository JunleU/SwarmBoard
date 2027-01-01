import { useCallback, useEffect, useMemo, useState } from 'react'
import { empty, type Snapshot } from './model.ts'
import { demoSessions } from './demo.ts'
import { newRecord, readChunks, sessionsFrom } from './codex.ts'

export const sources = { local: '本机会话', demo: '演示数据', imported: '文件导入' }
export type Source = keyof typeof sources

export function useSessions() {
  const [base] = useState(Date.now)
  const [now, setNow] = useState(base)
  const [paused, setPaused] = useState(false)
  const [interval, setIntervalTime] = useState(Number(localStorage.getItem('interval')) || 3)
  const [local, setLocal] = useState<Snapshot>(empty)
  const [imported, setImported] = useState<Snapshot>(empty)
  const [source, setSource] = useState<Source | null>(null)
  const [current, setCurrent] = useState('')
  const [problem, setProblem] = useState('')
  const [pending, setPending] = useState(false)

  const refresh = useCallback(async () => {
    setPending(true)
    try {
      const res = await fetch('/api/codex', {
        headers: { 'X-SwarmBoard': 'local' },
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) throw Error()
      const data: Snapshot = await res.json()
      setLocal(data)
      setProblem('')
      setSource((s) => s ?? (data.sessions.length ? 'local' : 'demo'))
      return data.sessions.length
    } catch {
      setProblem('无法读取本机日志，请在运行 Codex 的电脑上启动看板，或导入 JSONL。')
      setSource((s) => s ?? 'demo')
      return 0
    } finally {
      setPending(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
  }, [refresh])
  useEffect(() => {
    if (source !== 'local' || paused || pending) return
    const timer = setTimeout(refresh, interval * 1000)
    return () => clearTimeout(timer)
  }, [source, paused, pending, interval, refresh])
  useEffect(() => {
    if (paused) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [paused])

  const tick = Math.floor((now - base) / 10000)
  const demo = useMemo(() => demoSessions(base, tick), [base, tick])
  const recent = source === 'imported' ? imported : local
  const sessions = source === 'demo' ? demo : recent.sessions
  const session = sessions.find((s) => s.id === current) || sessions[0]
  useEffect(() => {
    if (session && session.id !== current) setCurrent(session.id)
  }, [session, current])
  function switchTo(next: Source, id = '') {
    setSource(next)
    setCurrent(id)
    setPaused(false)
  }
  async function importFiles(files: File[]) {
    if (!files.length) return
    if (files.length > 100 || files.reduce((n, f) => n + f.size, 0) > 256 * 1024 * 1024)
      throw Error('每次最多导入 100 个文件，合计不超过 256 MB。')
    const records = []
    for (const file of files) {
      const record = newRecord()
      await readChunks(record, file.stream())
      if (record.agent.id) records.push(record)
    }
    if (!records.length) throw Error('未识别到 Codex 会话，请选择包含 session_meta 的 JSONL 文件。')
    const sessions = sessionsFrom(records)
    setImported({ sessions, skipped: files.length - records.length, limited: false })
    switchTo('imported', sessions[0].id)
  }
  return {
    now,
    session,
    sessions,
    source,
    switchTo,
    importFiles,
    refresh,
    pending,
    paused,
    setPaused,
    problem,
    localCount: local.sessions.length,
    importCount: imported.sessions.length,
    interval,
    changeInterval: (n: number) => {
      setIntervalTime(n)
      localStorage.setItem('interval', String(n))
    },
    note:
      source === 'demo'
        ? ''
        : [
            source === 'local' && problem && '更新失败，已保留上次读取结果。',
            recent.limited && '已达到本机读取上限（最近 100 个文件，合计 256 MB）。',
            recent.skipped && `已跳过 ${recent.skipped} 个无法识别的文件。`,
          ]
            .filter(Boolean)
            .join(' '),
  }
}
export type Data = ReturnType<typeof useSessions>
