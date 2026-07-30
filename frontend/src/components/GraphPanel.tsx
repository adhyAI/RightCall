import { useMemo, useState } from 'react'
import type { GraphEdge, GraphNode, GraphResponse } from '../types'

const ICONS: Record<GraphNode['type'], string> = {
  Play: '⚽',
  Rule: '📜',
  Competition: '🏆',
  Sport: '🏟️',
  Video: '🎬',
}

const EDGE_STYLE: Record<GraphEdge['type'], { stroke: string; dash?: string; width: number }> = {
  VIOLATES: { stroke: '#d92d3d', width: 2.5 },
  SATISFIES: { stroke: '#1f9d55', width: 2.5 },
  SIMILAR_TO: { stroke: '#0b3d91', dash: '4 4', width: 1.5 },
  HAS_RULE: { stroke: '#c7d2e0', width: 1 },
  REFERENCES: { stroke: '#8b3fd1', dash: '2 3', width: 1.25 },
}

type View = 'focused' | 'full'

export function GraphPanel({ graph, centerId }: { graph: GraphResponse; centerId: string }) {
  const [hovered, setHovered] = useState<GraphNode | null>(null)
  const [view, setView] = useState<View>('focused')

  const visible = useMemo(() => {
    if (view === 'full') return graph

    // Focused: the play, only the rule(s) it actually used (+ their reference video),
    // any Competition applying to those rules, and precedent plays. No Sport hub, no
    // unused rules — a much easier read when the full rulebook has a dozen+ rules.
    const usedRuleIds = new Set(graph.nodes.filter((n) => n.type === 'Rule' && n.used).map((n) => n.id))
    const keepIds = new Set<string>([centerId, ...usedRuleIds])

    for (const edge of graph.edges) {
      if (edge.type === 'REFERENCES' && usedRuleIds.has(edge.source)) keepIds.add(edge.target)
      if (edge.type === 'SIMILAR_TO' && (edge.source === centerId || edge.target === centerId)) {
        keepIds.add(edge.source)
        keepIds.add(edge.target)
      }
    }

    const nodes = graph.nodes.filter((n) => keepIds.has(n.id))
    const edges = graph.edges.filter(
      (e) => keepIds.has(e.source) && keepIds.has(e.target) && e.type !== 'HAS_RULE',
    )
    return { nodes, edges }
  }, [graph, centerId, view])

  const count = visible.nodes.length
  const width = Math.max(680, 420 + count * 18)
  const height = Math.max(460, 300 + count * 12)
  const center = { x: width / 2, y: height / 2 }
  const radius = Math.min(width, height) / 2 - (count > 14 ? 60 : 90)
  const nodeR = count > 14 ? 18 : count > 8 ? 22 : 26

  const positions = useMemo(() => {
    const others = visible.nodes.filter((n) => n.id !== centerId)
    const map = new Map<string, { x: number; y: number }>()
    map.set(centerId, center)
    others.forEach((node, i) => {
      const angle = (i / Math.max(others.length, 1)) * 2 * Math.PI - Math.PI / 2
      map.set(node.id, {
        x: center.x + radius * Math.cos(angle),
        y: center.y + radius * Math.sin(angle),
      })
    })
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible.nodes, centerId, radius, center.x, center.y])

  return (
    <div className="relative rounded-xl border border-pitch-700/10 bg-pitch-900 p-2 shadow-sm">
      <div className="flex items-center justify-between px-2 pt-1">
        <span className="text-[10px] uppercase tracking-[0.15em] text-line/40">
          {view === 'full'
            ? 'Full rulebook — highlighted rule(s) are what this verdict actually used'
            : 'Just the rule(s), precedent, and source this verdict actually used'}
        </span>
        <div className="flex gap-1">
          {(['focused', 'full'] as View[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide transition-colors ${
                view === v
                  ? 'border-pitch-700 bg-pitch-700 text-white'
                  : 'border-pitch-700/20 text-line/50 hover:bg-pitch-800'
              }`}
            >
              {v === 'full' ? 'Full rulebook' : 'Focused'}
            </button>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        <circle cx={center.x} cy={center.y} r={radius - 10} fill="none" stroke="rgba(20,49,92,0.06)" strokeWidth={1} />

        {visible.edges
          .filter((e) => e.type === 'HAS_RULE')
          .map((edge, i) => {
            const from = positions.get(edge.source)
            const to = positions.get(edge.target)
            if (!from || !to) return null
            const style = EDGE_STYLE[edge.type]
            return (
              <line key={`has-rule-${i}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={style.stroke} strokeWidth={style.width} />
            )
          })}

        {visible.edges
          .filter((e) => e.type !== 'HAS_RULE')
          .map((edge, i) => {
            const from = positions.get(edge.source)
            const to = positions.get(edge.target)
            if (!from || !to) return null
            const style = EDGE_STYLE[edge.type]
            const midX = (from.x + to.x) / 2
            const midY = (from.y + to.y) / 2
            return (
              <g key={i}>
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={style.stroke} strokeWidth={style.width} strokeDasharray={style.dash} />
                <text x={midX} y={midY - 4} textAnchor="middle" className="font-mono-scoreboard" fontSize={9} fontWeight={600} fill={style.stroke}>
                  {edge.type}
                </text>
              </g>
            )
          })}

        {visible.nodes.map((node) => {
          const pos = positions.get(node.id)
          if (!pos) return null
          const isCenter = node.id === centerId
          const isDimmedRule = node.type === 'Rule' && node.used === false
          const r = isCenter ? nodeR + 8 : node.type === 'Sport' ? nodeR - 2 : nodeR
          const palette: Record<GraphNode['type'], { fill: string; stroke: string }> = {
            Play: { fill: 'rgba(31,157,85,0.12)', stroke: '#1f9d55' },
            Sport: { fill: 'rgba(242,183,5,0.12)', stroke: '#f2b705' },
            Rule: { fill: 'rgba(20,49,92,0.06)', stroke: '#14315c' },
            Competition: { fill: 'rgba(242,183,5,0.12)', stroke: '#c98a06' },
            Video: { fill: 'rgba(139,63,209,0.1)', stroke: '#8b3fd1' },
          }
          const { fill, stroke } = isCenter
            ? { fill: 'rgba(31,157,85,0.12)', stroke: '#1f9d55' }
            : isDimmedRule
              ? { fill: 'rgba(20,49,92,0.03)', stroke: 'rgba(20,49,92,0.15)' }
              : palette[node.type]

          return (
            <g
              key={node.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              onMouseEnter={() => setHovered(node)}
              onMouseLeave={() => setHovered((h) => (h?.id === node.id ? null : h))}
              className="cursor-pointer"
              opacity={isDimmedRule ? 0.55 : 1}
            >
              <circle r={r} fill={fill} stroke={stroke} strokeWidth={isCenter ? 2 : 1.5} />
              <text textAnchor="middle" dominantBaseline="central" fontSize={isCenter ? nodeR : nodeR - 6}>
                {ICONS[node.type]}
              </text>
              <text
                textAnchor="middle"
                y={r + 13}
                fontSize={count > 14 ? 8 : 10}
                fontWeight={isDimmedRule ? 400 : 600}
                fill="#142238"
                fillOpacity={isDimmedRule ? 0.5 : 0.8}
                className="font-mono-scoreboard"
              >
                {truncate(node.label, count > 14 ? 12 : 18)}
              </text>
            </g>
          )
        })}
      </svg>

      {hovered && (
        <div className="absolute bottom-2 left-2 right-2 rounded-lg border border-pitch-700/10 bg-white/95 p-3 text-xs text-line/80 shadow-md">
          <span className="font-semibold text-line">
            {ICONS[hovered.type]} {hovered.label}
            {hovered.type === 'Rule' && (hovered.used ? ' — used in this verdict' : ' — not used')}
          </span>
          {typeof hovered.text === 'string' && <p className="mt-1 opacity-80">{hovered.text}</p>}
          {typeof hovered.description === 'string' && <p className="mt-1 opacity-80">{hovered.description}</p>}
          {hovered.type === 'Video' && typeof hovered.url === 'string' && (
            <a href={hovered.url} target="_blank" rel="noreferrer" className="mt-1 block text-pitch-700 underline">
              Watch source video ↗
            </a>
          )}
        </div>
      )}
    </div>
  )
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}
