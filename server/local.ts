import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { newRecord, readChunks, sessionsFrom, type RecordData } from '../src/codex.ts'
import type { Snapshot } from '../src/model.ts'

const maxFiles = 100
const maxBytes = 256 * 1024 * 1024

// Codex stores rollout files in sessions/YYYY/MM/DD. Never follow directory links.
async function* logs(dir: string, depth = 0): AsyncGenerator<string> {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => b.name.localeCompare(a.name))) {
    const path = join(dir, entry.name)
    if (entry.isFile() && entry.name.endsWith('.jsonl')) yield path
    if (entry.isDirectory() && depth < 3 && /^\d{2,4}$/.test(entry.name)) yield* logs(path, depth + 1)
  }
}

interface Cached {
  ino: number
  offset: number
  mtime: number
  size: number
  data: RecordData
}

export function localReader(dir: string) {
  const cache = new Map<string, Cached>()
  return async function snapshot(): Promise<Snapshot> {
    const records: RecordData[] = []
    const seen = new Set<string>()
    let skipped = 0,
      limited = false,
      budget = maxBytes
    try {
      for await (const path of logs(dir)) {
        if (seen.size === maxFiles) {
          limited = true
          break
        }
        seen.add(path)
        try {
          const { size, ino, mtimeMs } = await stat(path)
          if (size > budget) {
            limited = true
            continue
          }
          budget -= size
          let item = cache.get(path)
          if (
            !item ||
            item.ino !== ino ||
            size < item.size ||
            (size === item.size && item.mtime !== mtimeMs)
          ) {
            item = { data: newRecord(), offset: 0, ino, mtime: mtimeMs, size }
          }
          if (size > item.offset) {
            const stream = createReadStream(path, { start: item.offset, end: size - 1 })
            item.offset += await readChunks(item.data, stream, false)
            item.mtime = mtimeMs
            item.size = size
          }
          cache.set(path, item)
          if (item.data.agent.id) records.push(item.data)
          else skipped++
        } catch {
          cache.delete(path)
          skipped++
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    for (const path of cache.keys()) if (!seen.has(path)) cache.delete(path)
    return { sessions: sessionsFrom(records), skipped, limited }
  }
}

export function localApi(dir = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions')) {
  const read = localReader(dir)
  let pending: Promise<Snapshot> | undefined
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url !== '/api/codex') return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '')
    const host = req.headers.host || ''
    if (
      !local ||
      !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
      req.method !== 'GET' ||
      req.headers['x-swarmboard'] !== 'local' ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    ) {
      res.statusCode = 403
      return res.end('{}')
    }
    try {
      pending ??= read().finally(() => {
        pending = undefined
      })
      res.end(JSON.stringify(await pending))
    } catch {
      res.statusCode = 500
      res.end('{}')
    }
  }
}
