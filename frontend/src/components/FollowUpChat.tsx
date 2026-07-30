import { useState } from 'react'
import type { ChatMessage, Sport } from '../types'

const SUGGESTIONS: Record<Sport, string[]> = {
  soccer: [
    'How would this have been called in a different competition?',
    'What precedent supports this verdict?',
    'Explain the rule in simpler terms.',
  ],
  cricket: ['What precedent supports this verdict?', 'Explain the rule in simpler terms.'],
  tennis: ['What precedent supports this verdict?', 'Explain the rule in simpler terms.'],
}

export function FollowUpChat({ playId, sport }: { playId: string; sport: Sport }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ask(question: string) {
    if (!question.trim()) return
    setMessages((m) => [...m, { role: 'user', text: question }])
    setInput('')
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/plays/${playId}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong')
      setMessages((m) => [...m, { role: 'assistant', text: data.answer }])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="rounded-xl border border-pitch-700/10 bg-pitch-900 p-4 shadow-sm">
      <span className="text-[10px] uppercase tracking-[0.15em] text-line/40">Ask a follow-up</span>

      {messages.length > 0 && (
        <div className="mt-3 space-y-2">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`rounded-lg px-3 py-2 text-sm ${
                m.role === 'user' ? 'bg-pitch-700 text-white' : 'bg-white text-line/90 border border-pitch-700/10'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>
      )}

      {messages.length === 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SUGGESTIONS[sport].map((s) => (
            <button
              key={s}
              onClick={() => ask(s)}
              className="rounded-full border border-pitch-700/15 bg-white px-2.5 py-1 text-[11px] text-pitch-700 hover:bg-pitch-800"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ask(input)}
          placeholder="Ask something else about this call..."
          className="flex-1 rounded-lg border border-pitch-700/20 bg-white px-3 py-2 text-sm text-line placeholder:text-line/30 focus:border-pitch-700 focus:outline-none"
        />
        <button
          onClick={() => ask(input)}
          disabled={loading}
          className="rounded-lg border border-gold bg-gold/10 px-3 text-sm font-medium text-gold-deep hover:bg-gold/20 disabled:opacity-40"
        >
          {loading ? '…' : 'Ask'}
        </button>
      </div>

      {error && <p className="mt-2 text-xs text-call-offside">{error}</p>}
    </div>
  )
}
