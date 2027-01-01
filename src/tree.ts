import type { Agent } from './model.ts'

export interface Point {
  x: number
  y: number
}

// Allocate one horizontal slot per leaf. Place each parent over the center of its subtree.
export function layout(agents: Agent[], cardW: number, cardH: number, gapX: number, gapY: number) {
  const children = new Map<string, Agent[]>()
  for (const a of agents) {
    if (!a.parent) continue
    if (!children.has(a.parent)) children.set(a.parent, [])
    children.get(a.parent)!.push(a)
  }
  const points = new Map<string, Point>()
  let columns = 0,
    height = 0
  function place(a: Agent, depth: number) {
    const begin = columns
    const kids = children.get(a.id)
    if (kids) for (const child of kids) place(child, depth + 1)
    else columns++
    const x = ((begin + columns - 1) / 2) * (cardW + gapX)
    const y = depth * (cardH + gapY)
    height = Math.max(y + cardH, height)
    points.set(a.id, { x, y })
  }
  place(agents[0], 0)
  return { points, width: columns * (cardW + gapX) - gapX, height }
}

export function link(parent: Point, child: Point, cardW: number, cardH: number) {
  const x = parent.x + cardW / 2,
    y = parent.y + cardH
  const dx = child.x - parent.x
  if (!dx) return `M${x} ${y}V${child.y}`
  const mid = (child.y + y) / 2
  const r = Math.sign(dx) * 13
  return `M${x} ${y}V${mid - 13}q0 13 ${r} 13h${dx - 2 * r}q${r} 0 ${r} 13V${child.y}`
}
