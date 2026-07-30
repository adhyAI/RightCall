import { readFile, unlink } from 'node:fs/promises'
import { run, closeDriver } from '../lib/neo4j.js'
import { uploadAsset, extractRulebookFromVideo } from '../lib/twelvelabs.js'
import { downloadYoutubeVideo } from '../lib/youtube.js'

// A real, comprehensive rules-explainer video — all 17 IFAB Laws of the Game
// extracted by TwelveLabs Pegasus directly from the video, not hand-transcribed.
const RULEBOOK_VIDEO_URL = 'https://www.youtube.com/watch?v=zCRuzvhujgI'
const RULEBOOK_VIDEO_TITLE = '17 Laws of Football EXPLAINED | Every Rule You Must Know!'

// Real, documented divergence: UEFA Champions League VAR only overturns offside calls
// that are "clear and obvious", while the Premier League enforces centimetre-precise
// offside off calibrated lines even for marginal calls. Layered onto Law 11 if extracted.
const COMPETITIONS = [
  {
    name: 'Premier League',
    interpretation:
      'Strict application: when calibrated (semi-automated) offside technology is available, the offside line is enforced to the calibrated result, including marginal (centimetre-level) offside positions.',
  },
  {
    name: 'Champions League',
    interpretation:
      'UEFA VAR protocol favours the "clear and obvious" standard for overturning on-field decisions: marginal, unclear offside calls are generally not overturned by VAR unless the offside is clear and obvious.',
  },
]

async function seed() {
  console.log(`Downloading rulebook source video: ${RULEBOOK_VIDEO_URL}`)
  const { path: downloadedPath, filename } = await downloadYoutubeVideo(RULEBOOK_VIDEO_URL)

  console.log('Uploading to TwelveLabs...')
  const buffer = await readFile(downloadedPath)
  const { assetId } = await uploadAsset(buffer, filename)
  await unlink(downloadedPath).catch(() => {})

  console.log('Running Pegasus extraction over the full video (this can take a few minutes)...')
  const laws = await extractRulebookFromVideo(`asset:${assetId}`)
  console.log(`Extracted ${laws.length} law(s) from the video.`)

  if (laws.length === 0) {
    throw new Error('TwelveLabs extracted zero laws from the video — aborting without touching the graph.')
  }

  // Clear prior soccer rulebook data so we don't end up with stale/duplicate rules.
  await run(
    `MATCH (s:Sport {name: 'soccer'}) OPTIONAL MATCH (s)-[:HAS_RULE]->(r:Rule)
     OPTIONAL MATCH (r)-[:REFERENCES]->(v:Video)
     OPTIONAL MATCH (c:Competition)-[:APPLIES]->(r)
     DETACH DELETE s, r, v, c`,
  )

  await run('MERGE (s:Sport {name: $name})', { name: 'soccer' })
  await run(
    `MERGE (v:Video {url: $url}) SET v.title = $title, v.source = 'youtube'`,
    { url: RULEBOOK_VIDEO_URL, title: RULEBOOK_VIDEO_TITLE },
  )

  for (const law of laws) {
    const id = `law-${law.lawNumber}`
    await run(
      `MERGE (r:Rule {id: $id})
       SET r.name = $name, r.text = $text, r.sport = 'soccer', r.lawNumber = $lawNumber, r.timestamp = $timestamp
       WITH r
       MATCH (s:Sport {name: 'soccer'})
       MERGE (s)-[:HAS_RULE]->(r)
       WITH r
       MATCH (v:Video {url: $videoUrl})
       MERGE (r)-[:REFERENCES]->(v)`,
      {
        id,
        name: `Law ${law.lawNumber} — ${law.title}`,
        text: law.text,
        lawNumber: law.lawNumber,
        timestamp: law.timestamp ?? null,
        videoUrl: RULEBOOK_VIDEO_URL,
      },
    )

    if (law.lawNumber === 11) {
      for (const comp of COMPETITIONS) {
        await run(
          `MERGE (c:Competition {name: $name})
           WITH c
           MATCH (r:Rule {id: $id})
           MERGE (c)-[a:APPLIES]->(r)
           SET a.interpretation = $interpretation`,
          { name: comp.name, id, interpretation: comp.interpretation },
        )
      }
    }
  }

  console.log(`Seeded ${laws.length} rules (from real video extraction) + ${COMPETITIONS.length} competition interpretations for soccer.`)
  await closeDriver()
}

seed().catch((err) => {
  console.error(err)
  process.exit(1)
})
