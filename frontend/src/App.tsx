import { useState } from 'react'
import { VideoDropzone } from './components/VideoDropzone'
import { VerdictCard } from './components/VerdictCard'
import { GraphPanel } from './components/GraphPanel'
import { RecentPlays } from './components/RecentPlays'
import { FollowUpChat } from './components/FollowUpChat'
import type { AnalyzeResponse, GraphResponse, Sport } from './types'

const SPORTS: { id: Sport; label: string; icon: string }[] = [
  { id: 'soccer', label: 'Soccer', icon: '⚽' },
  { id: 'cricket', label: 'Cricket', icon: '🏏' },
  { id: 'tennis', label: 'Tennis', icon: '🎾' },
]

const COMPETITIONS = ['Premier League', 'Champions League']

const STAGES = [
  'Watching the clip (TwelveLabs)…',
  'Matching the rulebook…',
  'Checking precedent…',
  'Writing the call to the graph…',
]

export default function App() {
  const [videoUrl, setVideoUrl] = useState('')
  const [sport, setSport] = useState<Sport>('soccer')
  const [competition, setCompetition] = useState('')
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [stage, setStage] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AnalyzeResponse | null>(null)
  const [graph, setGraph] = useState<GraphResponse | null>(null)
  const [graphError, setGraphError] = useState<string | null>(null)
  const [graphLoading, setGraphLoading] = useState(false)
  const [recentRefresh, setRecentRefresh] = useState(0)

  async function loadGraph(playId: string) {
    setGraphLoading(true)
    setGraphError(null)
    try {
      const graphRes = await fetch(`/api/graph/${playId}`)
      if (!graphRes.ok) {
        const body = await graphRes.json().catch(() => ({}))
        throw new Error(body.error ?? `Graph fetch failed (${graphRes.status})`)
      }
      setGraph(await graphRes.json())
    } catch (err) {
      setGraphError(err instanceof Error ? err.message : String(err))
    } finally {
      setGraphLoading(false)
    }
  }

  async function loadPastPlay(playId: string) {
    setLoading(true)
    setError(null)
    setResult(null)
    setGraph(null)
    setGraphError(null)
    try {
      const res = await fetch(`/api/plays/${playId}`)
      const data: AnalyzeResponse & { error?: string } = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load that play')
      setResult(data)
      if (data.sport) setSport(data.sport)
      await loadGraph(playId)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleAnalyze() {
    if (!videoUrl) {
      setError('Paste or drop a clip link first.')
      return
    }
    setLoading(true)
    setError(null)
    setResult(null)
    setGraph(null)
    setGraphError(null)
    setStage(0)

    const stageTimer = setInterval(() => {
      setStage((s) => Math.min(s + 1, STAGES.length - 1))
    }, 4000)

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoUrl,
          sport,
          question: question || undefined,
          competition: sport === 'soccer' && competition ? competition : undefined,
        }),
      })
      const data: AnalyzeResponse & { error?: string } = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong')
      setResult(data)

      if (data.playId) {
        await loadGraph(data.playId)
        setRecentRefresh((n) => n + 1)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      clearInterval(stageTimer)
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-6 py-10">
      <header className="mb-10 flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight text-pitch-700">
            CALL <span className="relative">IT<span className="absolute inset-x-0 -bottom-1 h-1 rounded-full bg-gold" /></span> RIGHT
          </h1>
          <p className="mt-1 text-sm text-line/60">
            An AI second opinion for contested calls — grounded in the rulebook, not vibes.
          </p>
        </div>
        <div className="font-mono-scoreboard text-xs text-line/40">
          TwelveLabs · Strands · OpenAI · Neo4j
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-4">
          <div className="flex gap-2">
            {SPORTS.map((s) => (
              <button
                key={s.id}
                onClick={() => setSport(s.id)}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  sport === s.id
                    ? 'border-pitch-700 bg-pitch-700 text-white shadow-sm'
                    : 'border-pitch-700/15 bg-pitch-900 text-line/60 hover:bg-pitch-800'
                }`}
              >
                {s.icon} {s.label}
              </button>
            ))}
          </div>

          <RecentPlays onSelect={loadPastPlay} refreshSignal={recentRefresh} />

          <VideoDropzone videoUrl={videoUrl} onChange={setVideoUrl} />

          {sport === 'soccer' && (
            <select
              value={competition}
              onChange={(e) => setCompetition(e.target.value)}
              className="w-full rounded-lg border border-pitch-700/20 bg-white px-3 py-2 text-sm text-line/80 focus:border-pitch-700 focus:outline-none"
            >
              <option value="">Compare across competitions (optional)</option>
              {COMPETITIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder='Ask something specific — e.g. "Why was this called offside?" — or leave blank for "Was this call correct?"'
            rows={3}
            className="w-full resize-none rounded-lg border border-pitch-700/20 bg-white px-3 py-2 text-sm text-line placeholder:text-line/30 focus:border-pitch-700 focus:outline-none"
          />

          <button
            onClick={handleAnalyze}
            disabled={loading}
            className="w-full rounded-lg bg-gold py-3 font-mono-scoreboard text-sm font-bold uppercase tracking-[0.2em] text-pitch-600 shadow-sm transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {loading ? STAGES[stage] : '🟢 Call It'}
          </button>

          {error && (
            <p className="rounded-lg border border-call-offside/40 bg-call-offside/10 px-3 py-2 text-sm text-call-offside">
              {error}
            </p>
          )}
        </section>

        <section className="space-y-4">
          {result ? (
            <VerdictCard result={result} graph={graph} />
          ) : (
            <div className="flex h-full min-h-[200px] items-center justify-center rounded-xl border border-dashed border-pitch-700/15 text-sm text-line/30">
              The verdict will appear here.
            </div>
          )}

          {result && !result.playId && (
            <div className="rounded-xl border border-call-inconclusive/30 bg-call-inconclusive/5 p-4 text-center text-sm text-call-inconclusive">
              This verdict wasn't written to the graph, so there's nothing to visualize for it.
            </div>
          )}

          {graphLoading && (
            <div className="rounded-xl border border-pitch-700/10 bg-pitch-900 p-4 text-center text-sm text-line/50">
              Loading graph…
            </div>
          )}

          {graphError && result?.playId && (
            <div className="rounded-xl border border-call-offside/30 bg-call-offside/5 p-4 text-center text-sm text-call-offside">
              Couldn't load the graph: {graphError}
              <button
                onClick={() => loadGraph(result.playId!)}
                className="ml-2 underline hover:opacity-80"
              >
                Retry
              </button>
            </div>
          )}

          {graph && result?.playId && <GraphPanel graph={graph} centerId={result.playId} />}

          {result?.playId && <FollowUpChat playId={result.playId} sport={result.sport ?? sport} />}
        </section>
      </div>
    </div>
  )
}
