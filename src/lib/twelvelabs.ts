import { TwelveLabs } from 'twelvelabs-js'
import { env } from './env.js'

const client = new TwelveLabs({ apiKey: env.twelveLabsApiKey })

const INDEX_NAME = 'call-it-right'
let cachedIndexId: string | null = null

async function getOrCreateIndex(): Promise<string> {
  if (cachedIndexId) return cachedIndexId

  const existing = await client.indexes.list()
  const found = existing.data.find((idx) => idx.indexName === INDEX_NAME)
  if (found?.id) {
    cachedIndexId = found.id
    return found.id
  }

  const index = await client.indexes.create({
    indexName: INDEX_NAME,
    models: [
      { modelName: 'marengo3.0', modelOptions: ['visual', 'audio'] },
      { modelName: 'pegasus1.2', modelOptions: ['visual', 'audio'] },
    ],
  })
  if (!index.id) throw new Error('TwelveLabs did not return an index id')
  cachedIndexId = index.id
  return index.id
}

async function waitForAssetReady(assetId: string): Promise<void> {
  while (true) {
    const asset = await client.assets.retrieve(assetId)
    if (asset.status === 'ready') return
    if (asset.status === 'failed') throw new Error('TwelveLabs could not process this video')
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
}

/** Uploads a raw file buffer to TwelveLabs and returns the asset id once it's ready to index. */
export async function uploadAsset(buffer: Buffer, filename: string): Promise<{ assetId: string }> {
  const file = new Blob([Uint8Array.from(buffer)])
  const asset = await client.assets.create({ method: 'direct', file, filename })
  if (!asset.id) throw new Error('TwelveLabs did not return an asset id')
  await waitForAssetReady(asset.id)
  return { assetId: asset.id }
}

const ASSET_PREFIX = 'asset:'

/** Resolves a `asset:<id>` ref or a public URL down to a ready TwelveLabs asset id. */
async function resolveAssetId(videoRef: string): Promise<string> {
  if (videoRef.startsWith(ASSET_PREFIX)) {
    return videoRef.slice(ASSET_PREFIX.length)
  }
  const asset = await client.assets.create({ method: 'url', url: videoRef })
  if (!asset.id) throw new Error('TwelveLabs did not return an asset id')
  await waitForAssetReady(asset.id)
  return asset.id
}

/** Indexes an asset (if not already) and returns the indexed-asset id once ready to analyze. */
async function indexAsset(assetId: string): Promise<string> {
  const indexId = await getOrCreateIndex()
  const created = await client.indexes.indexedAssets.create(indexId, { assetId })
  if (!created.id) throw new Error('TwelveLabs did not return an indexed asset id')

  const indexedAssetId = created.id
  while (true) {
    const indexedAsset = await client.indexes.indexedAssets.retrieve(indexId, indexedAssetId)
    if (indexedAsset.status === 'ready') break
    if (indexedAsset.status === 'failed') throw new Error('TwelveLabs indexing failed for this video')
    await new Promise((resolve) => setTimeout(resolve, 5000))
  }
  return indexedAssetId
}

/** Runs Pegasus over an indexed video. Pass a JSON schema for structured output, or omit for free text. */
async function analyzeVideo(indexedAssetId: string, prompt: string, jsonSchema?: Record<string, unknown>): Promise<string> {
  const result = await client.analyze({
    videoId: indexedAssetId,
    prompt,
    ...(jsonSchema ? { responseFormat: { type: 'json_schema', jsonSchema } } : {}),
  })
  return result.data ?? ''
}

export interface PlayDescription {
  videoId: string
  summary: string
  timestamp: string
}

const PLAY_PROMPT = `You are analyzing a contested officiating moment in a sports clip.
Describe precisely: what happened, which players/positions were involved, the exact
moment of the contested action (with an approximate timestamp in the clip), and any
detail relevant to the sport's rules (e.g. ball/line position, contact, timing).
Be factual and specific, not speculative.

Separately, note anything readable from an on-screen scoreboard/clock/lower-third
graphic if one is visible in frame: current score, match minute, team names, and any
player jersey numbers or names shown. Only report what is actually legible on screen —
if no scoreboard or player identification is visible, say so plainly instead of guessing.`

/**
 * Describes a play from either a public video URL or a `asset:<id>` reference
 * returned by uploadAsset — the latter skips re-fetching/re-uploading the file.
 */
export async function describePlay(videoRef: string): Promise<PlayDescription> {
  const assetId = await resolveAssetId(videoRef)
  const indexedAssetId = await indexAsset(assetId)
  const summary = await analyzeVideo(indexedAssetId, PLAY_PROMPT)

  return {
    videoId: indexedAssetId,
    summary,
    timestamp: new Date().toISOString(),
  }
}

const RULEBOOK_SCHEMA = {
  type: 'object',
  properties: {
    laws: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          lawNumber: { type: 'integer', minimum: 1, maximum: 17 },
          title: { type: 'string' },
          text: { type: 'string' },
          timestamp: { type: 'string' },
        },
        required: ['lawNumber', 'title', 'text'],
      },
    },
  },
  required: ['laws'],
}

export interface ExtractedLaw {
  lawNumber: number
  title: string
  text: string
  timestamp?: string
}

const RULEBOOK_PROMPT = `This video explains the Laws of the Game of association football (soccer).
For EVERY law discussed (there are 17 official IFAB Laws of the Game, from Law 1 "The Field
of Play" through Law 17 "The Corner Kick"), extract: the law number, its official title, a
factual 2-4 sentence summary of what the law actually says as explained in the video, and
the approximate timestamp (mm:ss) where it's discussed. Only include laws actually covered
in this video — do not invent content for laws that aren't discussed.`

/** Runs Pegasus over a rules-explainer video and extracts structured law entries. */
export async function extractRulebookFromVideo(videoRef: string): Promise<ExtractedLaw[]> {
  const assetId = await resolveAssetId(videoRef)
  const indexedAssetId = await indexAsset(assetId)
  const raw = await analyzeVideo(indexedAssetId, RULEBOOK_PROMPT, RULEBOOK_SCHEMA)
  const parsed = JSON.parse(raw) as { laws: ExtractedLaw[] }
  return parsed.laws
}
