import { tool } from '@strands-agents/sdk'
import z from 'zod'
import { randomUUID } from 'node:crypto'
import { run } from '../lib/neo4j.js'

export const writePlayToGraphTool = tool({
  name: 'write_play_to_graph',
  description:
    'Write this play into the Neo4j context graph as a Play node, linked to the rule(s) it satisfies or ' +
    'violates and to any similar precedent plays. This makes it precedent for future verdicts. ' +
    'Call this AFTER match_rules and find_similar_plays, once you have reached a verdict.',
  inputSchema: z.object({
    sport: z.string(),
    videoId: z.string(),
    description: z.string(),
    verdictSummary: z.string().describe('one-line verdict, e.g. "Offside — correct call"'),
    reasoning: z.string().describe('the full reasoning paragraph explaining the verdict'),
    matchImpact: z.string().optional().describe('impact on the match result, only if a scoreboard was visible'),
    competition: z.string().optional(),
    ruleLinks: z
      .array(
        z.object({
          ruleId: z.string(),
          relationship: z.enum(['VIOLATES', 'SATISFIES']),
        }),
      )
      .describe('rule ids returned by match_rules, with whether this play violates or satisfies each'),
    precedentPlayIds: z.array(z.string()).describe('play ids returned by find_similar_plays that are genuinely similar'),
  }),
  callback: async ({ sport, videoId, description, verdictSummary, reasoning, matchImpact, competition, ruleLinks, precedentPlayIds }) => {
    const playId = randomUUID()
    const createdAt = new Date().toISOString()

    await run(
      `CREATE (p:Play {
         id: $playId, sport: $sport, videoId: $videoId, description: $description,
         verdictSummary: $verdictSummary, reasoning: $reasoning, matchImpact: $matchImpact,
         competition: $competition, createdAt: $createdAt
       })`,
      {
        playId,
        sport,
        videoId,
        description,
        verdictSummary,
        reasoning,
        matchImpact: matchImpact ?? null,
        competition: competition ?? null,
        createdAt,
      },
    )

    for (const link of ruleLinks) {
      await run(
        `MATCH (p:Play {id: $playId}), (r:Rule {id: $ruleId})
         MERGE (p)-[:${link.relationship}]->(r)`,
        { playId, ruleId: link.ruleId },
      )
    }

    for (const precedentId of precedentPlayIds) {
      await run(
        `MATCH (p:Play {id: $playId}), (prev:Play {id: $precedentId})
         MERGE (p)-[:SIMILAR_TO]->(prev)`,
        { playId, precedentId },
      )
    }

    return { playId }
  },
})
