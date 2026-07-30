import { tool } from '@strands-agents/sdk'
import neo4j from 'neo4j-driver'
import z from 'zod'
import { run } from '../lib/neo4j.js'

export const findSimilarPlaysTool = tool({
  name: 'find_similar_plays',
  description:
    'Find prior Play precedent for this sport — past contested calls the agent already ruled on — ' +
    'so a new verdict can be checked for consistency against past ones.',
  inputSchema: z.object({
    sport: z.string(),
    limit: z.number().default(5),
  }),
  callback: async ({ sport, limit }) => {
    const records = await run(
      `MATCH (p:Play {sport: $sport})
       RETURN p.id AS id, p.description AS description, p.verdictSummary AS verdictSummary,
              p.createdAt AS createdAt
       ORDER BY p.createdAt DESC
       LIMIT $limit`,
      { sport, limit: neo4j.int(limit) },
    )

    return records.map((rec: any) => ({
      id: rec.get('id'),
      description: rec.get('description'),
      verdictSummary: rec.get('verdictSummary'),
      createdAt: rec.get('createdAt'),
    }))
  },
})
