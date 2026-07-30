import ytDlp from 'yt-dlp-exec'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'

const YOUTUBE_PATTERN = /(?:youtube\.com\/watch\?v=|youtu\.be\/)/i

export function isYoutubeUrl(url: string): boolean {
  return YOUTUBE_PATTERN.test(url)
}

/** Downloads a YouTube video to a temp file (capped at 480p for speed/reliability) and returns its path. */
export async function downloadYoutubeVideo(url: string): Promise<{ path: string; filename: string }> {
  const filename = `${randomUUID()}.mp4`
  const outputPath = path.join(tmpdir(), filename)

  await ytDlp(url, {
    output: outputPath,
    format: 'best[height<=480][ext=mp4]/best[ext=mp4]/best',
    noPlaylist: true,
    noWarnings: true,
  })

  return { path: outputPath, filename }
}
