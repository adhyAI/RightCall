import { useEffect, useState } from 'react'
import type { PlaySummary } from '../types'

const SPORT_ICON: Record<string, string> = { soccer: '⚽', cricket: '🏏', tennis: '🎾' }

function timeAgo(iso?: string): string {
  if (!iso) return ''
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.round(diffMs / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

export function RecentPlays({ onSelect, refreshSignal }: { onSelect: (playId: string) => void; refreshSignal?: number }) {
  const [plays, setPlays] = useState<PlaySummary[]>([])

  useEffect(() => {
    fetch('/api/plays/recent')
      .then((r) => r.json())
      .then((data) => setPlays(data.plays ?? []))
      .catch(() => setPlays([]))
  }, [refreshSignal])

  if (plays.length === 0) return null

  return (
    <div>
      <span className="text-[10px] uppercase tracking-[0.15em] text-line/40">
        Recently called — pick one instead of re-uploading
      </span>
      <div className="mt-2 flex flex-wrap gap-2">
        {plays.map((play) => (
          <button
            key={play.id}
            onClick={() => onSelect(play.id)}
            className="rounded-lg border border-pitch-700/15 bg-white px-3 py-1.5 text-left text-xs text-line/80 shadow-sm hover:border-pitch-700/40 hover:bg-pitch-900"
            title={play.description}
          >
            <span>{SPORT_ICON[play.sport] ?? '🏆'}</span>{' '}
            <span className="font-medium">{play.verdictSummary ?? play.sport}</span>
            {play.competition && <span className="text-line/40"> · {play.competition}</span>}
            <span className="ml-1 font-mono-scoreboard text-line/30">{timeAgo(play.createdAt)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
