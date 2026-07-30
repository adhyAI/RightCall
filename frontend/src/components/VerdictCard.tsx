import type { AnalyzeResponse, GraphResponse } from '../types'

function classify(verdict?: string): { label: string; color: string; ring: string; tint: string } {
  const v = (verdict ?? '').toLowerCase()
  if (v.includes('incorrect') || v.includes('wrong') || v.includes('overturn')) {
    return { label: 'CALL OVERTURNED', color: 'text-call-offside', ring: 'border-t-call-offside', tint: 'bg-call-offside/5' }
  }
  if (v.includes('inconclusive') || v.includes('unclear')) {
    return { label: 'INCONCLUSIVE', color: 'text-call-inconclusive', ring: 'border-t-call-inconclusive', tint: 'bg-call-inconclusive/5' }
  }
  if (v.includes('correct') || v.includes('confirm')) {
    return { label: 'CALL CONFIRMED', color: 'text-call-onside', ring: 'border-t-call-onside', tint: 'bg-call-onside/5' }
  }
  return { label: 'VERDICT', color: 'text-pitch-700', ring: 'border-t-pitch-700', tint: 'bg-pitch-900' }
}

export function VerdictCard({ result, graph }: { result: AnalyzeResponse; graph?: GraphResponse | null }) {
  const { label, color, ring, tint } = classify(result.verdict)

  const videoByRuleId = new Map<string, string>()
  if (graph) {
    for (const edge of graph.edges) {
      if (edge.type !== 'REFERENCES') continue
      const video = graph.nodes.find((n) => n.id === edge.target && n.type === 'Video')
      if (video) videoByRuleId.set(edge.source, video.id)
    }
  }

  return (
    <div className={`rounded-xl border border-pitch-700/10 border-t-4 ${ring} ${tint} p-5 shadow-sm`}>
      <div className="flex items-center justify-between border-b border-pitch-700/10 pb-3">
        <span className="font-mono-scoreboard text-xs uppercase tracking-[0.2em] text-line/50">
          Call It Right — Verdict
        </span>
        <span className={`font-mono-scoreboard text-sm font-bold tracking-wide ${color}`}>{label}</span>
      </div>

      {result.reasoning ? (
        <p className="mt-4 text-sm leading-relaxed text-line/90">{result.reasoning}</p>
      ) : (
        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-line/90">{result.message}</p>
      )}

      {result.ruleIds && result.ruleIds.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {result.ruleIds.map((id) => {
            const videoUrl = videoByRuleId.get(id)
            const chip = (
              <span className="rounded-full border border-pitch-700/15 bg-white px-2.5 py-1 font-mono-scoreboard text-[10px] uppercase tracking-wide text-pitch-700">
                📜 {id}
                {videoUrl && ' 🎬'}
              </span>
            )
            return videoUrl ? (
              <a key={id} href={videoUrl} target="_blank" rel="noreferrer" title="Watch the source video for this rule" className="hover:opacity-80">
                {chip}
              </a>
            ) : (
              <span key={id}>{chip}</span>
            )
          })}
        </div>
      )}

      {result.matchImpact && (
        <div className="mt-4 rounded-lg border border-gold/40 bg-gold/10 p-3">
          <span className="font-mono-scoreboard text-[10px] uppercase tracking-[0.2em] text-gold-deep">
            🏆 Impact on the match
          </span>
          <p className="mt-1 text-sm leading-relaxed text-line/90">{result.matchImpact}</p>
        </div>
      )}
    </div>
  )
}
