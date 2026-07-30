import express from 'express'
import cors from 'cors'
import multer from 'multer'
import { readFile, unlink } from 'node:fs/promises'
import { analyzeClip, askFollowUp } from './agent.js'
import { run, verifyConnection } from './lib/neo4j.js'
import { uploadAsset } from './lib/twelvelabs.js'
import { downloadYoutubeVideo, isYoutubeUrl } from './lib/youtube.js'

const app = express()
app.use(cors())
app.use(express.json())

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 500 * 1024 * 1024 } })

app.post('/api/upload', upload.single('video'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file uploaded (field name must be "video")' })
  try {
    const { assetId } = await uploadAsset(req.file.buffer, req.file.originalname)
    res.json({ videoRef: `asset:${assetId}` })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/upload-youtube', async (req, res) => {
  const { url } = req.body ?? {}
  if (!url || !isYoutubeUrl(url)) return res.status(400).json({ error: 'a valid YouTube URL is required' })

  let tempPath: string | null = null
  try {
    const { path: downloadedPath, filename } = await downloadYoutubeVideo(url)
    tempPath = downloadedPath
    const buffer = await readFile(downloadedPath)
    const { assetId } = await uploadAsset(buffer, filename)
    res.json({ videoRef: `asset:${assetId}` })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  } finally {
    if (tempPath) await unlink(tempPath).catch(() => {})
  }
})

function extractVerdictJson(text: string): Record<string, unknown> | null {
  const match = text.match(/```json\s*([\s\S]*?)```/)
  if (!match) return null
  try {
    return JSON.parse(match[1])
  } catch {
    return null
  }
}

app.get('/api/health', async (_req, res) => {
  try {
    await verifyConnection()
    res.json({ ok: true, neo4j: 'connected' })
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) })
  }
})

app.post('/api/analyze', async (req, res) => {
  const { videoUrl, sport, question, competition } = req.body ?? {}
  if (!videoUrl || !sport) {
    return res.status(400).json({ error: 'videoUrl and sport are required' })
  }

  try {
    const { text, playId } = await analyzeClip({ videoUrl, sport, question, competition })
    const structured = extractVerdictJson(text)
    // playId always comes from the real tool-call result, never the model's self-reported JSON —
    // it can fabricate a plausible-looking id even when write_play_to_graph was never called.
    res.json({ message: text, ...(structured ?? {}), playId: playId ?? undefined })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/plays/recent', async (req, res) => {
  const sport = typeof req.query.sport === 'string' ? req.query.sport : undefined
  try {
    const records = await run(
      `MATCH (p:Play)
       ${sport ? 'WHERE p.sport = $sport' : ''}
       RETURN p
       ORDER BY p.createdAt DESC
       LIMIT 6`,
      { sport },
    )
    const plays = records.map((rec: any) => rec.get('p').properties)
    res.json({ plays })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/plays/:playId', async (req, res) => {
  const { playId } = req.params
  try {
    const records = await run(
      `MATCH (p:Play {id: $playId})
       OPTIONAL MATCH (p)-[:VIOLATES|SATISFIES]->(r:Rule)
       OPTIONAL MATCH (p)-[:SIMILAR_TO]->(prev:Play)
       RETURN p, collect(DISTINCT r.id) AS ruleIds, collect(DISTINCT prev.id) AS precedentPlayIds`,
      { playId },
    )
    if (records.length === 0) return res.status(404).json({ error: 'play not found' })
    const rec = records[0] as any
    const play = rec.get('p').properties
    res.json({
      message: play.reasoning ?? play.verdictSummary,
      verdict: play.verdictSummary,
      reasoning: play.reasoning,
      matchImpact: play.matchImpact ?? undefined,
      playId: play.id,
      sport: play.sport,
      ruleIds: rec.get('ruleIds').filter(Boolean),
      precedentPlayIds: rec.get('precedentPlayIds').filter(Boolean),
    })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/plays/:playId/ask', async (req, res) => {
  const { playId } = req.params
  const { question } = req.body ?? {}
  if (!question) return res.status(400).json({ error: 'question is required' })
  try {
    const answer = await askFollowUp(playId, question)
    res.json({ answer })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/graph/:playId', async (req, res) => {
  const { playId } = req.params
  try {
    const records = await run(
      `MATCH (p:Play {id: $playId})
       OPTIONAL MATCH (p)-[usedRel:VIOLATES|SATISFIES]->(usedRule:Rule)
       WITH p, collect(DISTINCT {rule: usedRule, relType: type(usedRel)}) AS usedLinks
       MATCH (s:Sport {name: p.sport})-[:HAS_RULE]->(allRule:Rule)
       OPTIONAL MATCH (allRule)-[:REFERENCES]->(video:Video)
       WITH p, s, usedLinks, collect(DISTINCT {rule: allRule, video: video}) AS ruleVideoPairs
       OPTIONAL MATCH (p)-[:SIMILAR_TO]->(prev:Play)
       RETURN p, s, usedLinks, ruleVideoPairs, collect(DISTINCT prev) AS precedents`,
      { playId },
    )

    if (records.length === 0) return res.status(404).json({ error: 'play not found' })

    const rec = records[0] as any
    const play = rec.get('p').properties
    const sport = rec.get('s').properties
    const usedLinks: Map<string, string> = new Map(
      rec
        .get('usedLinks')
        .filter((l: any) => l.rule)
        .map((l: any) => [l.rule.properties.id, l.relType]),
    )
    const ruleVideoPairs = rec.get('ruleVideoPairs')
    const precedents = rec.get('precedents').filter(Boolean)

    const nodes: any[] = [
      { id: `sport:${sport.name}`, type: 'Sport', label: sport.name },
      { id: play.id, type: 'Play', label: play.verdictSummary ?? play.sport, ...play },
    ]
    const edges: any[] = []

    for (const pair of ruleVideoPairs) {
      const rule = pair.rule.properties
      const relType = usedLinks.get(rule.id)
      nodes.push({ id: rule.id, type: 'Rule', label: rule.name, used: Boolean(relType), ...rule })
      edges.push({ source: `sport:${sport.name}`, target: rule.id, type: 'HAS_RULE' })
      if (relType) {
        edges.push({ source: play.id, target: rule.id, type: relType })
      }

      if (pair.video) {
        const video = pair.video.properties
        if (!nodes.find((n) => n.id === video.url)) {
          nodes.push({ id: video.url, type: 'Video', label: video.title ?? 'Reference video', ...video })
        }
        edges.push({ source: rule.id, target: video.url, type: 'REFERENCES' })
      }
    }

    for (const prevNode of precedents) {
      const prev = prevNode.properties
      if (!nodes.find((n) => n.id === prev.id)) {
        nodes.push({ id: prev.id, type: 'Play', label: prev.verdictSummary ?? prev.sport, ...prev })
      }
      edges.push({ source: play.id, target: prev.id, type: 'SIMILAR_TO' })
    }

    res.json({ nodes, edges })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

const PORT = process.env.PORT ?? 8787
app.listen(PORT, () => console.log(`Call It Right API listening on :${PORT}`))
