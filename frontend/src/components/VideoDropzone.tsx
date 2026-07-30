import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react'

const YOUTUBE_PATTERN = /(?:youtube\.com\/watch\?v=|youtu\.be\/)/i

function isYoutubeUrl(url: string): boolean {
  return YOUTUBE_PATTERN.test(url)
}

export function VideoDropzone({
  videoUrl,
  onChange,
}: {
  videoUrl: string
  onChange: (ref: string) => void
}) {
  const [dragging, setDragging] = useState(false)
  const [stage, setStage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [resultLabel, setResultLabel] = useState<string | null>(null)
  const [urlText, setUrlText] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function handleFile(file: File) {
    setStage('⏳ Uploading to TwelveLabs…')
    setError(null)
    try {
      const formData = new FormData()
      formData.append('video', file)
      const res = await fetch('/api/upload', { method: 'POST', body: formData })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Upload failed')
      onChange(data.videoRef)
      setResultLabel(file.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setStage(null)
    }
  }

  async function handleYoutubeUrl(url: string) {
    setStage('📺 Downloading from YouTube… (can take a minute)')
    setError(null)
    try {
      const res = await fetch('/api/upload-youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'YouTube download failed')
      onChange(data.videoRef)
      setResultLabel(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setStage(null)
    }
  }

  function processUrl(url: string) {
    const trimmed = url.trim()
    if (!trimmed) return
    if (isYoutubeUrl(trimmed)) {
      handleYoutubeUrl(trimmed)
    } else {
      onChange(trimmed)
      setResultLabel(trimmed)
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)

    const uri = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
    if (uri) {
      setError(null)
      processUrl(uri)
      return
    }

    if (e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0])
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') processUrl(urlText)
  }

  function reset() {
    setResultLabel(null)
    setError(null)
    setUrlText('')
    onChange('')
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
        dragging ? 'border-gold bg-gold/10' : 'border-pitch-700/20 bg-pitch-900'
      }`}
    >
      {resultLabel && videoUrl ? (
        <div className="flex items-center justify-center gap-2 text-sm text-call-onside">
          <span>🎬</span>
          <span className="font-mono-scoreboard truncate max-w-[280px]">{resultLabel} — ready ✓</span>
          <button onClick={reset} className="ml-2 text-line/40 hover:text-line" title="Remove">
            ✕
          </button>
        </div>
      ) : stage ? (
        <div className="text-sm text-line/70">{stage}</div>
      ) : (
        <>
          <div className="text-3xl">🎥</div>
          <p className="mt-2 text-sm text-line/70">
            Drag a clip{' '}
            <button onClick={() => fileInputRef.current?.click()} className="underline hover:text-pitch-700">
              file
            </button>{' '}
            here, or paste a YouTube / direct video link below
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />

          <div className="mt-4 flex gap-2">
            <input
              type="url"
              value={urlText}
              onChange={(e) => setUrlText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="https://youtube.com/watch?v=... or a direct .mp4 link"
              className="flex-1 rounded-lg border border-pitch-700/20 bg-white px-3 py-2 text-sm text-line placeholder:text-line/30 focus:border-pitch-700 focus:outline-none"
            />
            <button
              onClick={() => processUrl(urlText)}
              className="rounded-lg border border-gold bg-gold/10 px-3 text-sm font-medium text-gold-deep hover:bg-gold/20"
            >
              Use
            </button>
          </div>
        </>
      )}

      {error && <p className="mt-2 text-xs text-call-offside">{error}</p>}
    </div>
  )
}
